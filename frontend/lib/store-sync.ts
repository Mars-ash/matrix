import type { Dispatch } from "react";
import type { AppAction, AppState } from "./store-types";
import type {
  Project,
  JO,
  Category,
  Item,
  TrialSession,
  TrialSessionSnapshot,
  TrialTextEntry,
  TrialCorrectiveActionEntry,
} from "./types";
import { api, ApiError } from "./api-client";
import { saveQueue } from "./save-queue";
import { defaultControls } from "./category";
import { isPoTrackingProcess, poTrackingLabel, isItemPoSent } from "./po-tracking";
import { isItemSubcontSent } from "./subcont-tracking";
import { findProjectAndJo } from "./reducers/reducer-utils";

/** Typing is saved this long after it stops. */
const TYPING_DELAY_MS = 800;
const UPLOAD_TIMEOUT_MS = 120_000;

type SessionResponse = { data: TrialSession };

/** For saves outside the report queue: tell the user instead of staying silent. */
const failed = (what: string) => (err: unknown) => saveQueue.report(what, err);

const excerpt = (value: unknown) => {
  const text = String(value);
  return text.length > 30 ? `${text.slice(0, 30)}…` : text;
};

/**
 * Dispatches background asynchronous API calls to synchronize optimistic
 * client state mutations with the backend database.
 */
export function syncActionToBackend(
  action: AppAction,
  rawDispatch: Dispatch<AppAction>,
  getState: () => AppState
): void {
  const state = getState();
  switch (action.type) {
      case "CREATE_PROJECT":
        api
          .createProject(action.name, action.customer, action.company, action.id)
          .then((res) => {
            if (res?.data) {
              rawDispatch({
                type: "SYNC_PROJECT",
                tempId: action.id,
                project: res.data,
              });
            }
          })
          .catch(failed("Proyek baru"));
        break;

      case "UPDATE_PROJECT":
        api
          .updateProject(action.projectId, {
            name: action.name,
            customer: action.customer,
            company: action.company,
          })
          .catch(failed("Ubah proyek"));
        break;

      case "DELETE_PROJECT":
        api.deleteProject(action.projectId).catch(failed("Hapus proyek"));
        break;

      case "CREATE_JO": {
        const proj = state.projects.find((p) => p.id === action.projectId || (p as any).tempId === action.projectId);
        const resolvedProjectId = proj?.id || action.projectId;
        api
          .createJO(resolvedProjectId, {
            id: action.id,
            joNumber: action.joNumber,
            product: action.product,
            type: action.joType,
            targetDate: action.targetDate,
            categories: action.categories,
          })
          .then((res) => {
            if (res?.data) {
              rawDispatch({
                type: "SYNC_JO",
                projectId: resolvedProjectId,
                tempJoId: action.id,
                jo: res.data,
              });
            }
          })
          .catch(failed("JO baru"));
        break;
      }

      case "DELETE_JO":
        api.deleteJO(action.joId).catch(failed("Hapus JO"));
        break;

      case "ADD_CATEGORY":
        api
          .addCategory(action.joId, {
            label: action.label,
            kind: action.kind,
            isCustom: action.isCustom,
          })
          .then((res) => {
            if (res?.data) {
              rawDispatch({
                type: "SYNC_CATEGORY",
                projectId: action.projectId,
                joId: action.joId,
                tempCategoryLabel: action.label,
                category: res.data,
              });
              action.onCreated?.(res.data.id);
            }
          })
          .catch(failed("Kategori baru"));
        break;

      case "UPDATE_CATEGORY":
        api
          .updateCategory(action.categoryId, {
            label: action.label,
          })
          .catch(failed("Ubah kategori"));
        break;

      case "DELETE_CATEGORY":
        api
          .deleteCategory(action.categoryId)
          .catch(failed("Hapus kategori"));
        break;

      case "ADD_ITEM": {
        const tempItemId = action.itemId;
        api
          .addItem(action.categoryId, action.item)
          .then((res) => {
            if (res?.data) {
              rawDispatch({
                type: "SYNC_ITEM",
                projectId: action.projectId,
                joId: action.joId,
                categoryId: action.categoryId,
                tempItemId,
                item: res.data,
              });
            }
          })
          .catch(failed("Item baru"));
        break;
      }

      case "INSERT_TRACKER_ITEM":
        break;

      case "ADD_ITEMS_BATCH": {
        const tempItemIds = action.items.map((i) => i.id).filter(Boolean) as string[];
        api
          .batchAddItems(action.categoryId, action.items)
          .then((res) => {
            if (res?.data) {
              rawDispatch({
                type: "SYNC_ITEMS_BATCH",
                projectId: action.projectId,
                joId: action.joId,
                categoryId: action.categoryId,
                items: res.data,
                tempItemIds: tempItemIds.length > 0 ? tempItemIds : undefined,
              });
            }
          })
          .catch(failed("Item baru"));
        break;
      }

      case "UPDATE_ITEM":
        api
          .updateItem(action.itemId, action.data)
          .catch(failed("Ubah item"));
        break;

      case "DELETE_ITEM":
        api
          .deleteItem(action.itemId)
          .catch(failed("Hapus item"));
        break;

      case "BATCH_DELETE_ITEMS":
        api
          .batchDeleteItems(action.itemIds)
          .catch(failed("Hapus item"));
        break;

      case "FINISH_JO":
        api.finishJO(action.joId).catch(failed("Selesaikan JO"));
        break;

      case "RESTORE_JO":
        api.restoreJO(action.joId).catch(failed("Pulihkan JO"));
        break;

      case "UPDATE_ITEM_SUBCONT": {
        let resolvedItemId = action.itemId;
        for (const p of state.projects) {
          for (const j of p.jos) {
            for (const cat of j.categories) {
              const it = cat.items.find((i) => i.id === action.itemId || (i as any).tempId === action.itemId);
              if (it) {
                resolvedItemId = it.id;
                break;
              }
            }
          }
        }
        api
          .updateItemSubcont(resolvedItemId, {
            isSubcont: action.isSubcont,
            subcontNotes: action.subcontNotes,
            subcontSupplier: action.subcontSupplier,
            subcontStatus: action.subcontStatus,
            subcontProcess: action.subcontProcess,
            qty: action.qty,
            arrivalTargetDate: action.arrivalTargetDate,
          })
          .catch(failed("Data subcont"));
        break;
      }

      case "BULK_SEND_PO": {
        const proj = state.projects.find((p) => p.id === action.projectId || (p as any).tempId === action.projectId);
        const j = proj?.jos.find((jo) => jo.id === action.joId || (jo as any).tempId === action.joId);
        const resolvedJoId = j?.id || action.joId;
        const resolvedItemIds = action.itemIds.map((id) => {
          for (const p of state.projects) {
            for (const jo of p.jos) {
              for (const cat of jo.categories) {
                const it = cat.items.find((i) => i.id === id || (i as any).tempId === id);
                if (it) return it.id;
              }
            }
          }
          return id;
        });
        const eligibleItemIds = resolvedItemIds.filter((id) => {
          for (const p of state.projects) {
            for (const jo of p.jos) {
              for (const cat of jo.categories) {
                const it = cat.items.find((i) => i.id === id);
                if (it) return !isItemPoSent(it, cat.kind);
              }
            }
          }
          return true;
        });
        if (eligibleItemIds.length === 0) break;
        api
          .bulkSendPo(resolvedJoId, {
            itemIds: eligibleItemIds,
            supplier: action.supplier,
            poNo: action.poNo,
            poDate: action.poDate,
            targetArrival: action.targetArrival,
            notes: action.notes,
          })
          .catch(failed("Kirim PO"));
        break;
      }

      case "UPDATE_STATUS": {
        const p = state.projects.find((pr) => pr.id === action.projectId || (pr as any).tempId === action.projectId);
        const j = p?.jos.find((jo) => jo.id === action.joId || (jo as any).tempId === action.joId);
        const cat = j?.categories.find((c) => c.id === action.categoryId || (c as any).tempId === action.categoryId);
        const it = cat?.items.find((i) => i.id === action.itemId || (i as any).tempId === action.itemId);
        const ctrl = it?.controls.find((c) => c.process === action.process);
        if (ctrl?.id) {
          api.updateControlStatus(ctrl.id, action.status, action.notes).catch(failed("Status proses"));
        }
        if (action.status === "In Progress SC" && it?.id) {
          api.updateItemSubcont(it.id, {
            isSubcont: true,
            subcontProcess: action.process,
            subcontStatus: "In Progress",
          }).catch(failed("Status proses"));
        }
        break;
      }

      case "UPDATE_PO_TRACKING": {
        const p = state.projects.find((pr) => pr.id === action.projectId || (pr as any).tempId === action.projectId);
        const j = p?.jos.find((jo) => jo.id === action.joId || (jo as any).tempId === action.joId);
        const cat = j?.categories.find((c) => c.id === action.categoryId || (c as any).tempId === action.categoryId);
        const it = cat?.items.find((i) => i.id === action.itemId || (i as any).tempId === action.itemId);
        const ctrl = it?.controls.find((c) => c.process === action.process);
        if (ctrl?.id) {
          const resolvedNotes =
            action.status === "Problem" && action.problemNotes?.trim()
              ? action.problemNotes.trim()
              : action.tracking.notes;
          api
            .updatePoTracking(ctrl.id, {
              status: action.status,
              problemNotes: action.problemNotes,
              supplier: action.tracking.supplier,
              poNo: action.tracking.poNo,
              poDate: action.tracking.poDate,
              targetArrival: action.tracking.targetArrival,
              notes: resolvedNotes,
              qty: action.qty,
            })
            .catch(failed("Tracking PO"));
        }
        break;
      }

      case "UPDATE_CONTROL_TARGET_DATE": {
        const p = state.projects.find((pr) => pr.id === action.projectId || (pr as any).tempId === action.projectId);
        const j = p?.jos.find((jo) => jo.id === action.joId || (jo as any).tempId === action.joId);
        const cat = j?.categories.find((c) => c.id === action.categoryId || (c as any).tempId === action.categoryId);
        const it = cat?.items.find((i) => i.id === action.itemId || (i as any).tempId === action.itemId);
        const ctrl = it?.controls.find((c) => c.process === action.process);
        if (ctrl?.id) {
          api.updateControlTargetDate(ctrl.id, action.targetDate).catch(failed("Tanggal target"));
        }
        break;
      }

      case "BULK_UPDATE_STATUS": {
        const proj = state.projects.find((p) => p.id === action.projectId || (p as any).tempId === action.projectId);
        const j = proj?.jos.find((jo) => jo.id === action.joId || (jo as any).tempId === action.joId);
        const resolvedJoId = j?.id || action.joId;
        const resolvedItemIds = action.itemIds.map((id) => {
          for (const p of state.projects) {
            for (const jo of p.jos) {
              for (const cat of jo.categories) {
                const it = cat.items.find((i) => i.id === id || (i as any).tempId === id);
                if (it) return it.id;
              }
            }
          }
          return id;
        });
        api
          .bulkUpdateStatus(resolvedJoId, {
            itemIds: resolvedItemIds,
            processes: action.processes || (action.process ? [action.process] : []),
            status: action.status,
            notes: action.notes,
          })
          .catch(failed("Status proses"));
        break;
      }

      case "BULK_SEND_SUBCONT": {
        const eligibleSubcontIds = action.itemIds.filter((id) => {
          for (const p of state.projects) {
            for (const jo of p.jos) {
              for (const cat of jo.categories) {
                const it = cat.items.find((i) => i.id === id);
                if (it) return !isItemSubcontSent(it, action.process);
              }
            }
          }
          return true;
        });
        if (eligibleSubcontIds.length === 0) break;
        api
          .bulkSendSubcont(action.joId, {
            itemIds: eligibleSubcontIds,
            process: action.process,
            supplier: action.supplier,
            arrivalTargetDate: action.arrivalTargetDate,
          })
          .catch(failed("Kirim subcont"));
        break;
      }

      case "BULK_UPDATE_TARGET_ARRIVAL":
        api
          .bulkTargetArrival(action.joId, {
            itemIds: action.itemIds,
            targetDate: action.targetDate,
          })
          .catch(failed("Target kedatangan"));
        break;

      case "CREATE_TRIAL_SESSION": {
        const { session } = action;
        saveQueue.save({
          label: `Laporan baru "${session.name}"`,
          entities: [session.id],
          creates: session.id,
          run: (options) =>
            api.createTrialSession(
              action.joId,
              {
                id: session.id,
                name: session.name,
                trialDate: session.trialDate,
                updateDate: session.updateDate,
                customer: session.customer,
                jobNo: session.jobNo,
                picName: session.picName,
                approvedByName: session.approvedByName,
              },
              options
            ),
          // The server starts a report with a blank finding under its own IDs.
          onDone: (res) =>
            rawDispatch({
              type: "SYNC_TRIAL_SESSION",
              projectId: action.projectId,
              joId: action.joId,
              session: (res as SessionResponse).data,
            }),
        });
        break;
      }

      case "DUPLICATE_TRIAL_SESSION": {
        const { session, sourceSessionId } = action;
        saveQueue.save({
          label: `Duplikat laporan "${session.name}"`,
          entities: [session.id, sourceSessionId],
          creates: session.id,
          run: async (options) => {
            // The server copies what it has, so wait until it has the source's changes.
            if (saveQueue.hasFailed(sourceSessionId)) {
              throw new ApiError("Ada perubahan laporan yang belum tersimpan", 409);
            }
            return api.duplicateTrialSession(
              sourceSessionId,
              { id: session.id, name: session.name, trialDate: session.trialDate, updateDate: session.updateDate },
              options
            );
          },
          onDone: (res) =>
            rawDispatch({
              type: "SYNC_TRIAL_SESSION",
              projectId: action.projectId,
              joId: action.joId,
              session: (res as SessionResponse).data,
              isCopy: true,
            }),
        });
        break;
      }

      case "UPDATE_TRIAL_SESSION":
        for (const [field, value] of Object.entries(action.updates)) {
          if (value === undefined) continue;
          saveQueue.save({
            label: `Data laporan: "${excerpt(value)}"`,
            entities: [action.sessionId],
            key: `session:${action.sessionId}:${field}`,
            delayMs: TYPING_DELAY_MS,
            run: (options) => api.updateTrialSession(action.sessionId, { [field]: value }, options),
          });
        }
        break;

      case "PUBLISH_TRIAL_SESSION_TO_VIEWER": {
        const { jo } = findProjectAndJo(state.projects, action.projectId, action.joId);
        const session = (jo?.trialSessions ?? []).find((s) => s.id === action.sessionId);
        if (!session) break;
        const at = new Date().toISOString();
        const snapshot: TrialSessionSnapshot = {
          id: session.id,
          joId: session.joId,
          name: session.name,
          trialDate: session.trialDate,
          updateDate: at,
          customer: session.customer,
          jobNo: session.jobNo,
          picName: session.picName,
          approvedByName: session.approvedByName,
          findings: structuredClone(session.findings ?? []),
          createdAt: session.createdAt,
          updatedAt: at,
        };
        saveQueue.save({
          label: `Update "${session.name}" ke viewer`,
          entities: [session.id],
          key: `publish:${session.id}`,
          outdatedByEdits: true,
          timeoutMs: UPLOAD_TIMEOUT_MS,
          run: async (options) => {
            // The customer must not see text that the draft on the server does not have.
            if (saveQueue.hasFailed(session.id)) {
              throw new ApiError("Ada perubahan laporan yang belum tersimpan", 409);
            }
            return api.publishTrialSession(session.id, snapshot, options);
          },
          onDone: () => rawDispatch({ ...action, confirmed: { snapshot, at } }),
        });
        break;
      }

      case "DELETE_TRIAL_SESSION":
        saveQueue.save({
          label: "Hapus laporan",
          entities: [action.sessionId],
          removes: action.sessionId,
          run: (options) => api.deleteTrialSession(action.sessionId, options),
        });
        break;

      case "DELETE_JO":
        // Handled above (lines 1373-1375)
        break;

      case "ADD_TRIAL_FINDING": {
        const { finding } = action;
        const entryIds = {
          problems: finding.problems[0]?.id,
          causes: finding.causes[0]?.id,
          correctiveActions: finding.correctiveActions[0]?.id,
        };
        saveQueue.save({
          label: "Temuan baru",
          entities: [action.sessionId, finding.id],
          creates: finding.id,
          run: (options) => api.addTrialFinding(action.sessionId, { id: finding.id, entryIds }, options),
        });
        break;
      }

      case "DELETE_TRIAL_FINDING":
        saveQueue.save({
          label: "Hapus temuan",
          entities: [action.sessionId, action.findingId],
          removes: action.findingId,
          run: (options) => api.deleteTrialFinding(action.findingId, options),
        });
        break;

      case "ADD_TRIAL_ENTRY": {
        const entry = action.entry as TrialTextEntry & Partial<TrialCorrectiveActionEntry>;
        saveQueue.save({
          label: "Baris baru",
          entities: [action.sessionId, action.findingId, entry.id],
          creates: entry.id,
          run: (options) =>
            api.addTrialEntry(
              action.findingId,
              {
                id: entry.id,
                section: action.section,
                text: entry.text,
                targetDate: entry.targetDate,
                pic: entry.pic,
                status: entry.status,
              },
              options
            ),
        });
        break;
      }

      case "UPDATE_TRIAL_ENTRY":
        for (const [field, value] of Object.entries(action.updates)) {
          if (value === undefined) continue;
          saveQueue.save({
            label: `Isian laporan: "${excerpt(value)}"`,
            entities: [action.sessionId, action.findingId, action.entryId],
            key: `entry:${action.entryId}:${field}`,
            delayMs: TYPING_DELAY_MS,
            run: (options) => api.updateTrialEntry(action.entryId, { [field]: value }, options),
          });
        }
        break;

      case "DELETE_TRIAL_ENTRY":
        saveQueue.save({
          label: "Hapus baris",
          entities: [action.sessionId, action.findingId, action.entryId],
          removes: action.entryId,
          run: (options) => api.deleteTrialEntry(action.entryId, options),
        });
        break;

      case "ADD_TRIAL_ENTRY_PHOTO": {
        const { file, photo } = action;
        if (!file) break;
        saveQueue.save({
          label: `Foto "${photo.name}"`,
          entities: [action.sessionId, action.findingId, action.entryId, photo.id],
          creates: photo.id,
          timeoutMs: UPLOAD_TIMEOUT_MS,
          run: (options) => api.uploadTrialPhoto(action.entryId, file, photo.id, options),
        });
        break;
      }

      case "REMOVE_TRIAL_ENTRY_PHOTO":
        saveQueue.save({
          label: "Hapus foto",
          entities: [action.sessionId, action.findingId, action.entryId, action.photoId],
          removes: action.photoId,
          run: (options) => api.deleteTrialPhoto(action.photoId, options),
        });
        break;

      case "ADD_PROCESS_PHOTO": {
        const p = state.projects.find((pr) => pr.id === action.projectId || (pr as any).tempId === action.projectId);
        const j = p?.jos.find((jo) => jo.id === action.joId || (jo as any).tempId === action.joId);
        const cat = j?.categories.find((c) => c.id === action.categoryId || (c as any).tempId === action.categoryId);
        const it = cat?.items.find((i) => i.id === action.itemId || (i as any).tempId === action.itemId);
        const ctrl = it?.controls.find((c) => c.process === action.process);
        if (ctrl?.id && action.file) {
          api
            .uploadControlPhoto(ctrl.id, action.file)
            .then((res) => {
              if (res?.data) {
                rawDispatch({
                  type: "SYNC_PROCESS_PHOTO",
                  projectId: action.projectId,
                  joId: action.joId,
                  categoryId: action.categoryId,
                  itemId: action.itemId,
                  process: action.process,
                  tempPhotoId: action.photo.id,
                  photo: res.data,
                });
              }
            })
            .catch(failed("Foto proses"));
        }
        break;
      }

      case "REMOVE_PROCESS_PHOTO": {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(action.photoId);
        if (isUuid) {
          api
            .deleteControlPhoto(action.photoId)
            .catch(failed("Hapus foto proses"));
        }
        break;
      }

      default:
        break;
    }
}

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth";
import type { CustomerAccount, Project } from "@/lib/types";
import CustomerAccountsPage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/accounts",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/auth", () => ({ useAuth: vi.fn() }));

const projects = [
  { id: "p1", name: "HB24", customer: "PT Astra Daihatsu Motor", jos: [] },
  { id: "p2", name: "D74A", customer: "PT Astra Daihatsu Motor", jos: [] },
  { id: "sys", name: "Tanpa JO", customer: "PT Astra Daihatsu Motor", isSystem: true, jos: [] },
] as unknown as Project[];

vi.mock("@/lib/store", () => ({
  useAppState: () => ({ projects, isHydrated: true }),
  useAppDispatch: () => vi.fn(),
}));

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    api: {
      getCustomerAccounts: vi.fn(),
      createCustomerAccount: vi.fn(),
      updateCustomerAccount: vi.fn(),
      resetCustomerAccountPassword: vi.fn(),
      getPartners: vi.fn(),
    },
  };
});

const budi: CustomerAccount = {
  id: 7,
  name: "Budi Santoso",
  username: "adm-budi",
  email: null,
  customerName: "PT Astra Daihatsu Motor",
  isActive: true,
  projectCount: 2,
};

function signInAs(role: "controller" | "viewer") {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 1, name: "Admin", email: null, role },
    token: "t",
    role,
    isController: role === "controller",
    isViewer: role === "viewer",
    isCustomer: false,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
  });
}

/** Picks a customer the way a user does: type to filter, then choose from the list. */
async function pickCustomer(search: string, option: RegExp) {
  const user = userEvent.setup();
  const combobox = screen.getByRole("combobox", { name: /Customer \*/ });
  await user.click(combobox);
  await user.type(combobox, search);
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("Akun Customer page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getPartners).mockResolvedValue([
      { id: "c1", name: "PT Astra Daihatsu Motor", type: "customer", status: "active" },
      { id: "c2", name: "PT Toyota Boshoku Indonesia", type: "customer", status: "active" },
    ]);
  });

  it("is closed to non-controllers", () => {
    signInAs("viewer");
    render(<CustomerAccountsPage />);
    expect(screen.getByText("Halaman ini khusus admin")).toBeInTheDocument();
    expect(api.getCustomerAccounts).not.toHaveBeenCalled();
  });

  it("lists accounts and flags one whose customer matches no project", async () => {
    signInAs("controller");
    vi.mocked(api.getCustomerAccounts).mockResolvedValue([
      budi,
      { ...budi, id: 8, name: "Salah Ketik", username: "typo", customerName: "PT Astra", projectCount: 0, isActive: false },
    ]);
    render(<CustomerAccountsPage />);

    const budiRow = (await screen.findByText("Budi Santoso")).closest("tr")!;
    expect(within(budiRow).getByText("2 project")).toBeInTheDocument();
    expect(within(budiRow).getByText("Aktif")).toBeInTheDocument();

    const typoRow = screen.getByText("Salah Ketik").closest("tr")!;
    expect(within(typoRow).getByText("0 · tidak ada yang cocok")).toBeInTheDocument();
    expect(within(typoRow).getByText("Nonaktif")).toBeInTheDocument();
  });

  it("creates an account and shows the login details to hand over", async () => {
    signInAs("controller");
    vi.mocked(api.getCustomerAccounts).mockResolvedValue([]);
    vi.mocked(api.createCustomerAccount).mockResolvedValue({ data: budi, message: "ok" });
    render(<CustomerAccountsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "+ Tambah Akun" }));
    await pickCustomer("astra", /PT Astra Daihatsu Motor/);
    expect(screen.getByText("Bisa melihat 2 project atas nama customer ini.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nama *"), { target: { value: "Budi Santoso" } });
    fireEvent.change(screen.getByLabelText("Username *"), { target: { value: "adm budi" } });
    fireEvent.change(screen.getByLabelText("Password *"), { target: { value: "rahasia123" } });
    fireEvent.click(screen.getByRole("button", { name: "Buat Akun" }));

    await screen.findByText("Akun customer dibuat");
    expect(api.createCustomerAccount).toHaveBeenCalledWith({
      name: "Budi Santoso",
      username: "admbudi",
      email: undefined,
      customerName: "PT Astra Daihatsu Motor",
      password: "rahasia123",
    });
    expect(screen.getByText("rahasia123")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Selesai" }));
    expect(await screen.findByText("Budi Santoso")).toBeInTheDocument();
  });

  it("will not create an account without a customer from the list", async () => {
    signInAs("controller");
    vi.mocked(api.getCustomerAccounts).mockResolvedValue([]);
    render(<CustomerAccountsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "+ Tambah Akun" }));
    const user = userEvent.setup();
    await user.type(screen.getByRole("combobox", { name: /Customer \*/ }), "PT Ngarang");
    await user.click(screen.getByLabelText("Nama *"));
    await user.type(screen.getByLabelText("Nama *"), "X");
    await user.type(screen.getByLabelText("Username *"), "x");
    await user.click(screen.getByRole("button", { name: "Buat Akun" }));

    expect(await screen.findByText("Pilih customer.")).toBeInTheDocument();
    expect(api.createCustomerAccount).not.toHaveBeenCalled();
  });

  it("shows the server's message next to the field it is about", async () => {
    signInAs("controller");
    vi.mocked(api.getCustomerAccounts).mockResolvedValue([]);
    vi.mocked(api.createCustomerAccount).mockRejectedValue(
      new ApiError("The given data was invalid.", 422, { errors: { username: ["Username sudah dipakai akun lain."] } })
    );
    render(<CustomerAccountsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "+ Tambah Akun" }));
    await pickCustomer("astra", /PT Astra Daihatsu Motor/);
    fireEvent.change(screen.getByLabelText("Nama *"), { target: { value: "Budi" } });
    fireEvent.change(screen.getByLabelText("Username *"), { target: { value: "adm-budi" } });
    fireEvent.click(screen.getByRole("button", { name: "Buat Akun" }));

    expect(await screen.findByText("Username sudah dipakai akun lain.")).toBeInTheDocument();
  });

  it("asks before switching an account off", async () => {
    signInAs("controller");
    vi.mocked(api.getCustomerAccounts).mockResolvedValue([budi]);
    vi.mocked(api.updateCustomerAccount).mockResolvedValue({ data: { ...budi, isActive: false }, message: "ok" });
    render(<CustomerAccountsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Aksi akun Budi Santoso" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Nonaktifkan" }));
    expect(api.updateCustomerAccount).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Nonaktifkan" }));
    await waitFor(() => expect(api.updateCustomerAccount).toHaveBeenCalledWith(7, { isActive: false }));
    expect(await screen.findByText("Nonaktif")).toBeInTheDocument();
  });
});

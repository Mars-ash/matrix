import { type Page, expect } from "@playwright/test";

export class DashboardPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto("/");
    await expect(this.page.getByRole("heading", { name: "Project Control" })).toBeVisible();
  }

  async search(query: string) {
    const input = this.page.getByPlaceholder("Filter project / JO...");
    await input.fill(query);
  }

  async globalSearch(query: string) {
    const input = this.page.getByRole("searchbox", { name: "Cari part di semua JO" });
    await input.fill(query);
  }

  async openFirstJo() {
    const expandAllBtn = this.page.getByRole("button", { name: "Buka Semua" });
    await this.page
      .locator("a[href*='/projects/'][href*='/jos/'], button:has-text('Buka Semua')")
      .first()
      .waitFor({ state: "visible" });
    if (await expandAllBtn.isVisible()) {
      await expandAllBtn.click();
    }
    const joWithItems = this.page.locator("a[href*='/projects/'][href*='/jos/']").filter({ hasText: "126.110" });
    if (await joWithItems.count() > 0) {
      await joWithItems.first().click();
    } else {
      await this.page.locator("a[href*='/projects/'][href*='/jos/']").first().click();
    }
    await expect(this.page).toHaveURL(/\/projects\/.*\/jos\/.*/);
  }

  async getRoleBadgeText(): Promise<string> {
    const header = this.page.locator("header");
    return (await header.textContent()) || "";
  }

  async isNewItemButtonVisible(): Promise<boolean> {
    return await this.page.getByRole("button", { name: "+ Tambah Baru" }).isVisible();
  }
}

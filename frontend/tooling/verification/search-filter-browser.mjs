/** Exercise the same icon → modal → existing criterion path as the user. */
export async function openSearchFilters(page, name = 'Lọc') {
  const dialog = page.getByRole('dialog', { name, exact: true });
  if (!(await dialog.isVisible())) await page.getByRole('button', { name, exact: true }).click();
  await dialog.waitFor();
  return dialog;
}

export async function chooseSearchFilter(page, label, option, name = 'Lọc', navigates = false) {
  const dialog = await openSearchFilters(page, name);
  const control = dialog.getByRole('combobox', { name: label, exact: true });
  if (await control.evaluate((element) => element.tagName === 'SELECT')) await control.selectOption({ label: option });
  else {
    await control.click();
    await page.getByRole('option', { name: option, exact: true }).click();
  }
  if (!navigates) await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
}

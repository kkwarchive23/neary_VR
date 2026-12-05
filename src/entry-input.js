export function formatBirthDate(value) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)].filter(Boolean).join('.');
}

export function formatBirthInput(input) {
  formatNumericInput(input, formatBirthDate);
}

function groups(digits, widths) {
  const parts = []; let at = 0;
  for (const width of widths) { if (at < digits.length) parts.push(digits.slice(at, at + width)); at += width; }
  if (at < digits.length) parts.push(digits.slice(at));
  return parts.join('-');
}

export function formatPhoneNumber(value) {
  const digits = value.replace(/\D/g, '').slice(0, 15);
  if (!digits) return value.trim().startsWith('+') ? '+' : '';
  if (value.trim().startsWith('+')) {
    if (digits.startsWith('82')) {
      const local = digits.slice(2), prefix = local.startsWith('2') ? 1 : 2;
      return ['+82', groups(local, [prefix, local.length === prefix + 7 ? 3 : 4, 4])].filter(Boolean).join('-');
    }
    return '+' + groups(digits, [3, 3, 4, 4]);
  }
  const prefix = digits.startsWith('02') ? 2 : 3;
  return groups(digits, [prefix, digits.length === prefix + 7 ? 3 : 4, 4]);
}

export function formatPhoneInput(input) {
  formatNumericInput(input, formatPhoneNumber);
}

function formatNumericInput(input, formatter) {
  const before = input.value;
  const digitsBeforeCaret = before.slice(0, input.selectionStart ?? before.length).replace(/\D/g, '').length;
  input.value = formatter(before);
  let caret = 0, digits = 0;
  if (!digitsBeforeCaret && before.slice(0, input.selectionStart ?? before.length).includes('+') && input.value.startsWith('+')) caret = 1;
  while (caret < input.value.length && digits < digitsBeforeCaret) {
    if (/\d/.test(input.value[caret])) digits++;
    caret++;
  }
  input.setSelectionRange(caret, caret);
}

export const CI_PHONE_LENGTH = 10
export const CI_PHONE_PREFIXES = ['01', '05', '07'] as const
export const CI_PHONE_HINT =
  'Format Côte d’Ivoire : 10 chiffres commençant par 01, 05 ou 07 (ex. 0700000000)'
export const CI_PHONE_PATTERN = '(01|05|07)\\d{8}'

export function normalizeCiPhone(value: string) {
  return value.replace(/\D/g, '').slice(0, CI_PHONE_LENGTH)
}

export function ciPhoneError(
  value: string,
  label = 'Le téléphone',
  opts?: { required?: boolean },
) {
  const v = normalizeCiPhone(value)
  if (!v) return opts?.required ? `${label} est obligatoire.` : null
  if (v.length !== CI_PHONE_LENGTH) return `${label} doit contenir 10 chiffres.`
  if (!CI_PHONE_PREFIXES.some((p) => v.startsWith(p))) {
    return `${label} doit commencer par 01, 05 ou 07.`
  }
  return null
}

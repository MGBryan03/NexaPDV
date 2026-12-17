/**
 * Justificativa de auditoria de verdade (QA 17/12): "1111111111" e
 * "0000000000" passavam no mínimo de caracteres. Exige tamanho mínimo,
 * pelo menos duas palavras e letras — número repetido não é justificativa.
 */
export function isMeaningfulJustification(raw: string | null | undefined, minLength = 10): boolean {
  const text = String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (text.length < minLength) return false;
  const letters = text.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letters.length < Math.min(8, minLength)) return false;
  if (/^(.)\1+$/.test(text.replace(/\s/g, ""))) return false;
  return text.split(" ").filter((w) => /[A-Za-zÀ-ÿ]{2,}/.test(w)).length >= 2;
}

export const JUSTIFICATION_HINT =
  "Informe uma justificativa de verdade (mínimo 10 caracteres, com palavras) para auditoria.";

// Liens d'invitation (QR code) et redirection après connexion.

/** Chemin interne uniquement (évite les redirections vers un autre site). */
export const safeNext = (raw?: string | null) => (raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/");

/**
 * Adresse à mettre dans le lien : celle de la page, sauf sur localhost où l'on prend l'adresse publique
 * (tunnel, GP_APP_URL) pour qu'un téléphone puisse l'ouvrir. `local` = le lien ne marchera que sur ce PC.
 */
export function inviteBase(appUrl?: string | null): { base: string; local: boolean } {
  const onLocalhost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
  if (onLocalhost && appUrl) return { base: appUrl.replace(/\/+$/, ""), local: false };
  return { base: window.location.origin, local: onLocalhost };
}

export const inviteLink = (base: string, code: string) => `${base}/rejoindre/${code}`;

/** Code saisi ou lien collé (…/rejoindre/AB12CD) → code en majuscules sans espaces. */
export const codeFromInput = (s: string) =>
  (s.match(/rejoindre\/([A-Za-z0-9]+)/)?.[1] ?? s).replace(/[^A-Za-z0-9]/g, "").toUpperCase();

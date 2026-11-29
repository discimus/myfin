let luxonModulePromise = null;

/**
 * Carrega o Luxon sob demanda. O módulo só é baixado quando o usuário
 * seleciona um arquivo OFX, mantendo o carregamento inicial leve.
 *
 * @returns {Promise<typeof import('luxon')>}
 */
export function loadLuxon() {
  if (!luxonModulePromise) {
    luxonModulePromise = import('luxon').catch((error) => {
      luxonModulePromise = null;
      throw error;
    });
  }

  return luxonModulePromise;
}

const OFX_DATE_PATTERN =
  /^(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2})(\d{2}))?(?:\.\d+)?(?:\[([+-]?\d+(?:\.\d+)?)(?::[^\]]*)?\])?/;

/**
 * Converte uma data OFX (ex.: `20240115120000[-3:BRT]`) em `Date`.
 * Retorna `null` quando a data não é válida.
 *
 * @param {unknown} rawValue
 * @returns {Promise<Date|null>}
 */
export async function parseOfxDate(rawValue) {
  const raw = String(rawValue ?? '').trim();
  const match = raw.match(OFX_DATE_PATTERN);

  if (!match) {
    return null;
  }

  const [, year, month, day, hour = '00', minute = '00', second = '00'] = match;
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  const { DateTime } = await loadLuxon();

  // O offset do OFX descreve a hora local do banco. Para não deslocar o dia
  // de uma transação noturna, preservamos a data "de parede" em UTC.
  const dateTime = DateTime.fromISO(iso, { zone: 'utc' });

  return dateTime.isValid ? dateTime.toJSDate() : null;
}

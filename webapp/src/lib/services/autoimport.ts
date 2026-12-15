import { settings } from '../stores/settings.svelte';
import { kvGet, kvSet } from '../db/db.svelte';
import { addGames } from '../db/games';
import { analyseGame } from './analysis.svelte';
import { fetchChessCom, fetchLichess, type OnlineGame } from './online';
import { toast } from '../ui/toast.svelte';
import { t } from '../i18n/i18n.svelte';

let running = false;

/** Importa en segundo plano las partidas nuevas de tus usuarios vinculados y las analiza. */
export async function runAutoImport(manual = false): Promise<number> {
  if (running || !navigator.onLine) return 0;
  const sources: [string, 'lichess' | 'chesscom', (u: string, max: number, since?: number) => Promise<OnlineGame[]>][] = [];
  if (settings.lichessUser) sources.push([settings.lichessUser, 'lichess', fetchLichess]);
  if (settings.chesscomUser) sources.push([settings.chesscomUser, 'chesscom', fetchChessCom]);
  if (!sources.length) return 0;
  running = true;
  let total = 0;
  try {
    for (const [user, source, fetcher] of sources) {
      const key = `autoimport.${source}.${user.toLowerCase()}`;
      const since = await kvGet<number>(key, 0);
      // Primera vez: las 10 últimas; después, solo las posteriores.
      const games = await fetcher(user, since ? 30 : 10, since || undefined);
      if (!games.length) continue;
      const added = await addGames(games.map((g) => ({ game: g.game, source, externalId: g.externalId, userSide: g.userSide })));
      await kvSet(key, Math.max(since, ...games.map((g) => g.playedAt)));
      total += added.length;
      for (const row of added) void analyseGame(row.id);
    }
    if (total) toast(t('autoImported', { count: total }), 'ok');
    else if (manual) toast(t('importedCount', { count: 0 }));
  } catch {
    if (manual) toast(t('onlineNetwork'), 'error');
  } finally {
    running = false;
  }
  return total;
}

export function startAutoImport() {
  if (!settings.autoImport) return;
  setTimeout(() => void runAutoImport(), 2500);
}

// Parcours de vérification complet contre une API EN MARCHE : propriétaire, locataire, paiement, sécurité.
// ⚠ Il CRÉE des données de test (maison, unités, locataire) : à lancer sur une base de démo, jamais chez un client.
// Usage : OWNER_IDENTIFIER=mamadou OWNER_PASSWORD='...' npm run smoke -- --yes
const API = process.env.API_URL ?? 'http://localhost:4000', ORIGIN = process.env.FRONT_ORIGIN ?? 'http://localhost:3000';
const owner = { id: process.env.OWNER_IDENTIFIER ?? '', pw: process.env.OWNER_PASSWORD ?? '' };
if (!process.argv.includes('--yes') || !owner.id || !owner.pw) { console.error('Ce script crée des données de test.\nUsage : OWNER_IDENTIFIER=... OWNER_PASSWORD=... npm run smoke -- --yes'); process.exit(1); }

class Session {
  jar = new Map<string, string>(); csrf = '';
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const h: Record<string, string> = { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers };
    if (this.jar.size) h.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (this.csrf && method !== 'GET' && !headers['X-CSRF-Token']) h['X-CSRF-Token'] = this.csrf;
    const res = await fetch(`${API}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) this.jar.set(kv.slice(0, i), v); else this.jar.delete(kv.slice(0, i)); }
    const text = await res.text();
    let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { /* réponse non JSON */ }
    return { status: res.status, body: json, text };
  }
  async login(id: string, pw: string) { const r = await this.call('POST', '/api/auth/login', { identifier: id, password: pw }); if (r.status === 200) this.csrf = r.body.csrfToken; return r; }
}

let ok = 0, ko = 0;
const check = (label: string, cond: boolean, detail = '') => { cond ? ok++ : ko++; console.log(`${cond ? '  ✓' : '  ✗'} ${label}${!cond && detail ? `  → ${detail}` : ''}`); };
const step = (t: string) => console.log(`\n${t}`);
const today = new Date(), iso = (d: Date) => d.toISOString().slice(0, 10), ts = Date.now().toString(36);

async function main() {
  step('1. Le serveur répond');
  const h = (await fetch(`${API}/health`).then((r) => r.json()).catch(() => null)) as { status?: string } | null;
  check('GET /health', h?.status === 'ok', `API injoignable sur ${API} — le serveur est-il démarré (npm run dev) ?`);
  if (h?.status !== 'ok') return;

  step('2. Sécurité de base');
  const anon = new Session();
  check('sans connexion, le tableau de bord est refusé (401)', (await anon.call('GET', '/api/dashboard')).status === 401);
  check('un mauvais mot de passe est refusé (401)', (await new Session().call('POST', '/api/auth/login', { identifier: owner.id, password: 'MauvaisMotDePasse1' })).status === 401);

  step('3. Le propriétaire se connecte et crée sa structure');
  const o = new Session(), l = await o.login(owner.id, owner.pw);
  check('connexion du propriétaire', l.status === 200 && l.body?.user?.role === 'OWNER', `statut ${l.status} — identifiant ou mot de passe incorrect ?`);
  if (l.status !== 200) return;
  check('sans jeton CSRF, une écriture est refusée (403)', (await o.call('POST', '/api/properties', { name: 'x' }, { 'X-CSRF-Token': 'faux' })).status === 403);
  const p = await o.call('POST', '/api/properties', { name: `Maison test ${ts}`, kind: 'Immeuble', address: 'Rue 1', city: 'Dakar', dueDay: 5 });
  check('création d’une maison', p.status === 201, JSON.stringify(p.body));
  const propertyId = p.body?.property?.id;
  const u = await o.call('POST', '/api/units/bulk', { propertyId, count: 2, prefix: 'T', startAt: 1, type: 'Appartement', rent: 150000, deposit: 150000, advanceMonths: 3, fees: [{ label: 'Eau', amount: 5000 }, { label: 'Électricité', amount: 12000 }] });
  check('création de 2 unités en lot (T1, T2)', u.status === 201 && u.body?.units?.length === 2, JSON.stringify(u.body));
  const unitId = u.body?.units?.[0]?.id;

  step('4. Contrat et nouveau locataire');
  const tenantId = `smoke.${ts}`;
  const start = new Date(today.getTime() - 35 * 86_400_000);
  const c = await o.call('POST', '/api/leases', { unitId, tenant: { name: 'Locataire Test', identifier: tenantId, phone: '+221770000000' }, startedOn: iso(start), periodicity: 'MENSUELLE' });
  check('création du contrat (mot de passe à usage unique renvoyé)', c.status === 201 && !!c.body?.oneTimePassword, JSON.stringify(c.body));
  const leaseId = c.body?.lease?.id, oneTime = c.body?.oneTimePassword;
  check('l’échéancier est généré (loyer et frais en lignes séparées)', (c.body?.installments?.[0]?.lines?.length ?? 0) === 3);
  check('l’avance reçue est enregistrée sans être touchée (450 000)', c.body?.lease?.advance?.initial === 450000);
  check('une 2e location sur la même unité est refusée (409)', (await o.call('POST', '/api/leases', { unitId, tenant: { name: 'Autre', identifier: `autre.${ts}` }, startedOn: iso(start), periodicity: 'MENSUELLE' })).status === 409);

  step('5. Le locataire : première connexion, droits limités, déclaration de paiement');
  const t = new Session(), tl = await t.login(tenantId, oneTime);
  check('connexion avec le mot de passe à usage unique', tl.status === 200 && tl.body?.user?.mustChangePassword === true);
  check('avant d’avoir changé son mot de passe, tout est bloqué (403)', (await t.call('GET', '/api/leases')).status === 403);
  const ch = await t.call('POST', '/api/auth/change-password', { currentPassword: oneTime, newPassword: 'SmokeTest2026' }); t.csrf = ch.body?.csrfToken ?? t.csrf;
  check('changement du mot de passe', ch.status === 200);
  const mine = await t.call('GET', '/api/leases');
  check('le locataire voit son contrat, et seulement le sien', mine.status === 200 && mine.body?.leases?.length === 1);
  check('le locataire n’accède pas à la gestion des accès (403)', (await t.call('GET', '/api/users')).status === 403);
  check('le locataire n’accède pas au journal (403)', (await t.call('GET', '/api/audit')).status === 403);
  const det = await t.call('GET', `/api/leases/${leaseId}`);
  const rentLine = det.body?.installments?.[0]?.lines?.[0];
  const key = `smoke-${ts}-0001`;
  const d1 = await t.call('POST', '/api/payments', { leaseId, mode: 'MOBILE_MONEY', paidOn: iso(today), lines: [{ lineId: rentLine?.id, amount: rentLine?.amount }] }, { 'Idempotency-Key': key });
  check('déclaration du loyer par le locataire (en attente de confirmation)', d1.status === 201 && d1.body?.payment?.status === 'DECLARED', JSON.stringify(d1.body));
  const d2 = await t.call('POST', '/api/payments', { leaseId, mode: 'MOBILE_MONEY', paidOn: iso(today), lines: [{ lineId: rentLine?.id, amount: rentLine?.amount }] }, { 'Idempotency-Key': key });
  check('rejouer la même demande ne crée pas de doublon', d2.status === 200 && d2.body?.replayed === true && d2.body?.payment?.id === d1.body?.payment?.id);
  check('le locataire ne peut pas confirmer son propre paiement (403)', (await t.call('POST', `/api/payments/${d1.body?.payment?.id}/confirm`)).status === 403);

  step('6. Le propriétaire confirme : reçu, soldes, bilan');
  const cf = await o.call('POST', `/api/payments/${d1.body?.payment?.id}/confirm`);
  check('confirmation → reçu numéroté', cf.status === 200 && /^R-\d{4}-\d{5}$/.test(cf.body?.payment?.receiptNumber ?? ''), JSON.stringify(cf.body));
  console.log(`      reçu : ${cf.body?.payment?.receiptNumber}`);
  const after = await o.call('GET', `/api/leases/${leaseId}`);
  const i0 = after.body?.installments?.[0];
  check('le loyer est réglé, les frais restent dus (paiement partiel)', i0?.lines?.[0]?.remaining === 0 && i0?.lines?.[1]?.remaining === 5000 && i0?.status === 'PARTIAL');
  check('l’avance reçue reste 450 000 ; seule la projection baisse', after.body?.lease?.advance?.initial === 450000);
  const rep = await o.call('GET', `/api/reports/tenant-ledger?tenantId=${c.body?.lease?.tenant?.id}`);
  check('bilan du locataire : une ligne par période', rep.status === 200 && (rep.body?.leases?.[0]?.rows?.length ?? 0) >= 2);
  for (const r of rep.body?.leases?.[0]?.rows ?? []) console.log(`      ${r.period.padEnd(18)} total ${String(r.total).padStart(7)}  payé ${String(r.paid).padStart(7)}  reste ${String(r.remaining).padStart(7)}  ${r.status}`);
  const dash = await o.call('GET', '/api/dashboard');
  check('tableau de bord propriétaire', dash.status === 200 && dash.body?.role === 'OWNER' && dash.body?.cashflow?.length === 12);
  check('le journal d’audit a tout enregistré', (await o.call('GET', '/api/audit?limit=20')).body?.entries?.some((e: any) => e.action === 'payment_confirmed'));
  check('déconnexion', (await o.call('POST', '/api/auth/logout')).status === 204);
  check('après déconnexion, la session est refusée (401)', (await o.call('GET', '/api/dashboard')).status === 401);
}
main().catch((e) => { console.error('Erreur inattendue :', e); ko++; }).finally(() => {
  console.log(`\n${ko === 0 ? '✅' : '❌'} ${ok} contrôles réussis, ${ko} échec(s)\n`);
  if (ko === 0) console.log('Données de test créées : « Maison test … », unités T1/T2, locataire « smoke.… » (à supprimer de la base de démo si besoin).');
  process.exit(ko === 0 ? 0 : 1);
});

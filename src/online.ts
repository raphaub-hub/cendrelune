// Partie à deux téléphones : une liaison directe entre les deux appareils (WebRTC, par PeerJS).
// Le serveur public de PeerJS ne sert qu'à se trouver grâce au code de partie ; ensuite les coups passent
// d'un téléphone à l'autre. Aucun compte, aucune donnée personnelle : seulement les coups joués.
import { Peer, type DataConnection } from 'peerjs';

export type Side = 0 | 1;
/** Ce qui circule entre les deux téléphones. */
export type Msg =
  | { t: 'move'; id: number; x: number; z: number; face: number; spots?: [number, number][] }
  | { t: 'attack'; a: number; b: number; dice: number[]; back: number[] }
  | { t: 'care'; a: number; b: number; dice: number[] }
  | { t: 'hold'; id: number }
  | { t: 'power'; id: number; dice?: number[][] }
  | { t: 'end' }
  | { t: 'new' }
  /** la partie a déjà ses deux joueurs */
  | { t: 'full' }
  | { t: 'sync'; fresh: boolean; game: unknown };

const address = (code: string) => `cendrelune-v1-${code}`;
/** code de partie : quatre chiffres, faciles à dicter */
const newCode = () => String(Math.floor(Math.random() * 10000)).padStart(4, '0');

interface Pipe { send(m: unknown): void; close(): void }

export class Link {
  ok = false;
  onMsg: (m: Msg) => void = () => {};
  onStatus: (ok: boolean) => void = () => {};
  private pipe?: Pipe;
  private stopped = false;
  private peer?: Peer;
  private timer?: ReturnType<typeof setTimeout>;
  /** jeton de l'invité : seul le même téléphone peut reprendre la place après une coupure */
  private token = Math.random().toString(36).slice(2);
  private guest?: string;
  /** ce qu'il faut garder pour reprendre la partie : le jeton de l'invité, des deux côtés */
  get secret() { return this.side ? this.token : this.guest; }
  constructor(readonly side: Side, readonly code: string) {}
  send(m: Msg) { if (this.ok) this.pipe?.send(m); }
  close() { this.stopped = true; this.ok = false; clearTimeout(this.timer); this.pipe?.close(); this.peer?.destroy(); }
  private status(ok: boolean) { if (this.ok !== ok) { this.ok = ok; this.onStatus(ok); } }

  /** Branche une connexion PeerJS ; l'invité la relance tout seul si elle tombe. */
  private attach(c: DataConnection) {
    const lost = () => {
      if (this.pipe !== c || this.stopped) return;
      this.status(false);
      if (this.side === 1) this.later(2500);
    };
    // un invité qui revient alors que l'ancienne connexion semble encore ouverte : on lui renvoie quand même la partie
    c.on('open', () => { if (this.pipe && this.pipe !== c) this.pipe.close(); this.pipe = c; if (this.ok) this.onStatus(true); else this.status(true); });
    c.on('data', d => { if (this.pipe !== c) return; if ((d as Msg).t === 'full') this.close(); this.onMsg(d as Msg); });
    c.on('close', lost);
    c.on('error', lost);
  }
  /** Une seule nouvelle tentative à la fois. */
  private later(ms: number) { clearTimeout(this.timer); this.timer = setTimeout(() => this.redial(), ms); }
  private dial() {
    const c = this.peer!.connect(address(this.code), { reliable: true, serialization: 'json', metadata: { token: this.token } });
    this.attach(c);
    this.pipe = c;
    return c;
  }
  private redial() {
    if (this.stopped || this.ok || !this.peer) return;
    if (this.peer.disconnected) this.peer.reconnect();
    const c = this.dial();
    // sans réponse, on abandonne cette tentative et on recommence
    this.timer = setTimeout(() => { if (!this.ok && this.pipe === c) { this.pipe = undefined; c.close(); this.redial(); } }, 6000);
  }

  /** Crée une partie : on reçoit un code à donner à l'adversaire. Celui qui crée joue les Vivants. */
  static host(again?: { code: string; guest?: string }, tries = 0): Promise<Link> {
    return new Promise((done, fail) => {
      const code = again?.code ?? newCode(), link = new Link(0, code), peer = new Peer(address(code));
      let open = false;
      link.peer = peer;
      link.guest = again?.guest;
      peer.on('open', () => { open = true; done(link); });
      peer.on('connection', c => {
        const token = (c.metadata as { token?: string } | undefined)?.token;
        if (link.guest && token !== link.guest) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); }); return; } // la partie a déjà son adversaire
        link.guest = token;
        link.attach(c);
      });
      peer.on('disconnected', () => { if (!link.stopped) setTimeout(() => { if (!link.stopped && peer.disconnected) peer.reconnect(); }, 1500); });
      peer.on('error', e => {
        // code déjà pris : un autre code, ou, pour reprendre une partie, on attend que le serveur libère l'ancien
        if (!open && e.type === 'unavailable-id') { peer.destroy(); if (!again) Link.host().then(done, fail); else if (tries < 24) setTimeout(() => Link.host(again, tries + 1).then(done, fail), 2500); else fail(e); }
        else if (!open) fail(e);
      });
    });
  }

  /** Rejoint la partie dont on a reçu le code. L'invité joue les Morts. */
  static join(code: string, token?: string): Promise<Link> {
    return new Promise((done, fail) => {
      const link = new Link(1, code), peer = new Peer();
      if (token) link.token = token;
      let settled = false;
      const end = (e?: unknown) => { if (settled) return; settled = true; if (e) { link.close(); fail(e); } else done(link); };
      link.peer = peer;
      link.onStatus = ok => { if (ok) end(); };
      peer.on('open', () => link.dial());
      peer.on('error', e => { if (!settled) end(e.type === 'peer-unavailable' ? new Error('Aucune partie avec ce code') : e); else if (e.type === 'peer-unavailable') link.later(2500); });
      setTimeout(() => end(new Error('Pas de réponse : vérifie le code et la connexion')), 20000);
    });
  }

  /** Pour les essais : deux onglets du même navigateur se parlent sans réseau. */
  static local(side: Side, code: string): Link {
    const link = new Link(side, code), bc = new BroadcastChannel('cendrelune-' + code);
    link.pipe = { send: m => bc.postMessage({ from: side, m }), close: () => bc.close() };
    bc.onmessage = e => {
      const { from, m, hello } = e.data as { from: Side; m?: Msg; hello?: 'hi' | 'back' };
      if (from === side) return;
      // un onglet qui (re)vient dit bonjour : comme une reconnexion par internet, l'hôte renvoie alors la partie
      if (hello === 'hi') { if (link.ok) link.onStatus(true); else link.status(true); bc.postMessage({ from: side, hello: 'back' }); return; }
      if (hello === 'back') { if (!link.ok) link.status(true); return; }
      if (m) link.onMsg(m);
    };
    bc.postMessage({ from: side, hello: 'hi' });
    return link;
  }
}

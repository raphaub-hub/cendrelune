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
  | { t: 'end' }
  | { t: 'new' }
  | { t: 'sync'; fresh: boolean; game: unknown };

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const address = (code: string) => `cendrelune-v1-${code}`;
const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

interface Pipe { send(m: unknown): void; close(): void }

export class Link {
  ok = false;
  onMsg: (m: Msg) => void = () => {};
  onStatus: (ok: boolean) => void = () => {};
  private pipe?: Pipe;
  private stopped = false;
  private peer?: Peer;
  constructor(readonly side: Side, readonly code: string) {}
  send(m: Msg) { if (this.ok) this.pipe?.send(m); }
  close() { this.stopped = true; this.ok = false; this.pipe?.close(); this.peer?.destroy(); }
  private status(ok: boolean) { if (this.ok !== ok) { this.ok = ok; this.onStatus(ok); } }

  /** Branche une connexion PeerJS ; l'invité la relance tout seul si elle tombe. */
  private attach(c: DataConnection) {
    const lost = () => {
      if (this.pipe !== c || this.stopped) return;
      this.status(false);
      if (this.side === 1) setTimeout(() => this.redial(), 2500);
    };
    c.on('open', () => { if (this.pipe && this.pipe !== c) this.pipe.close(); this.pipe = c; this.status(true); });
    c.on('data', d => { if (this.pipe === c) this.onMsg(d as Msg); });
    c.on('close', lost);
    c.on('error', lost);
  }
  private redial() {
    if (this.stopped || this.ok || !this.peer) return;
    if (this.peer.disconnected) this.peer.reconnect();
    const c = this.peer.connect(address(this.code), { reliable: true, serialization: 'json' });
    this.attach(c);
    this.pipe = c;
    setTimeout(() => { if (!this.ok && this.pipe === c) { c.close(); this.redial(); } }, 6000);
  }

  /** Crée une partie : on reçoit un code à donner à l'adversaire. Celui qui crée joue les Vivants. */
  static host(): Promise<Link> {
    return new Promise((done, fail) => {
      const code = newCode(), link = new Link(0, code), peer = new Peer(address(code));
      let open = false;
      link.peer = peer;
      peer.on('open', () => { open = true; done(link); });
      peer.on('connection', c => link.attach(c));
      peer.on('disconnected', () => { if (!link.stopped) setTimeout(() => { if (!link.stopped && peer.disconnected) peer.reconnect(); }, 1500); });
      peer.on('error', e => {
        if (!open && e.type === 'unavailable-id') { peer.destroy(); Link.host().then(done, fail); }
        else if (!open) fail(e);
      });
    });
  }

  /** Rejoint la partie dont on a reçu le code. L'invité joue les Morts. */
  static join(code: string): Promise<Link> {
    return new Promise((done, fail) => {
      const link = new Link(1, code.toUpperCase()), peer = new Peer();
      let settled = false;
      const end = (e?: unknown) => { if (settled) return; settled = true; if (e) { link.close(); fail(e); } else done(link); };
      link.peer = peer;
      link.onStatus = ok => { if (ok) end(); };
      peer.on('open', () => { const c = peer.connect(address(link.code), { reliable: true, serialization: 'json' }); link.attach(c); link.pipe = c; });
      peer.on('error', e => { if (!settled) end(e.type === 'peer-unavailable' ? new Error('Aucune partie avec ce code') : e); else if (e.type === 'peer-unavailable') setTimeout(() => link.redial(), 2500); });
      setTimeout(() => end(new Error('Pas de réponse : vérifie le code et la connexion')), 20000);
    });
  }

  /** Pour les essais : deux onglets du même navigateur se parlent sans réseau. */
  static local(side: Side, code: string): Link {
    const link = new Link(side, code), bc = new BroadcastChannel('cendrelune-' + code);
    link.pipe = { send: m => bc.postMessage({ from: side, m }), close: () => bc.close() };
    bc.onmessage = e => {
      const { from, m, hello } = e.data as { from: Side; m?: Msg; hello?: boolean };
      if (from === side) return;
      if (hello !== undefined) { if (!link.ok) { link.status(true); bc.postMessage({ from: side, hello: true }); } return; }
      if (m) link.onMsg(m);
    };
    bc.postMessage({ from: side, hello: true });
    return link;
  }
}

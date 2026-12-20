// Description des modèles : quelles articulations d'origine correspondent à notre squelette, quelles armes, quelles retouches.
const sides = (f) => Object.assign({}, ...['L', 'R'].map(s => Object.fromEntries(Object.entries(f(s)).map(([k, v]) => [k + s, v]))));
const bum = { hips: /^hips?_/, spine1: ['hips', 'spine2', 0.55], spine2: /^spine_/, chest: /^chest_\d+$/, neck: /^neck_/, head: /^head_\d+$/,
  ...sides(s => ({ shoulder: new RegExp(`^${s}_shoulder`), arm: new RegExp(`^${s}_arm`), fore: new RegExp(`^${s}_elbow`), hand: new RegExp(`^${s}_wrist`), thigh: new RegExp(`^${s}_leg`), shin: new RegExp(`^${s}_knee`), foot: new RegExp(`^${s}_ankle`), toe: new RegExp(`^${s}_foot`) })) };
const bumFingers = /^[LR]_(thumb|point|middle|ring|pink)/;
const quick = { hips: /_Hips_/, spine1: /_Spine_/, spine2: /_Spine1_/, chest: /_Spine2_/, neck: /_Neck_/, head: /_Head_/,
  ...sides(s => { const n = s === 'L' ? 'Left' : 'Right'; return { shoulder: new RegExp(n + 'Shoulder'), arm: new RegExp(n + 'Arm'), fore: new RegExp(n + 'ForeArm'), hand: new RegExp(n + 'Hand'), thigh: new RegExp(n + 'UpLeg'), shin: new RegExp(n + 'Leg'), foot: new RegExp(n + 'Foot'), toe: new RegExp(n + 'ToeBase') }; }) };
const bip = { hips: /Pelvis/, spine1: /Spine_/, spine2: /Spine1/, chest: /Spine2/, neck: /Neck1/, head: /Head1/,
  ...sides(s => ({ shoulder: new RegExp(s + '_Clavicle'), arm: new RegExp(s + '_UpperArm'), fore: new RegExp(s + '_Forearm'), hand: new RegExp(s + '_Hand'), thigh: new RegExp(s + '_Thigh'), shin: new RegExp(s + '_Calf'), foot: new RegExp(s + '_Foot'), toe: new RegExp(s + '_Toe0') })) };
const pts = (c, f) => ({ ...c, ...sides(s => Object.fromEntries(Object.entries(f).map(([k, [x, y, z]]) => [k, [s === 'L' ? x : -x, y, z]]))) });
const dark = (b, s, c = 1.08) => (i) => i.modulate({ brightness: b, saturation: s }).linear(c, 128 * (1 - c) * 0.6);

export const FIGS = {
  // --- Les vivants
  paladin: { pose: 'bind', map: bum, fingers: bumFingers, drop: [/shortsword/, /scabbard/i], height: 2.42, gear: { epee: { from: /^bastardsword/, length: 1.75, grip: 0.11, flip: true } } },
  soldat: { pose: 'bind', map: bum, fingers: bumFingers, drop: [/pistol/i, /^knife/],
    gear: { epee: { file: 'paladin', pick: /^shortsword/, length: 1.3, grip: 0.11, flip: true }, bouclier: { file: 'bouclier', length: 1.05, grip: 0.5, bone: 'handL', hold: 'shield', at: [-0.05, 0.08, 0.02], turn: [0, 180, 180] } },
    mats: [[/Crusader/, { color: [0.07, 0.085, 0.12, 1], grade: (i) => i.modulate({ saturation: 0.25 }) }]] },
  cuirasse: { file: 'fknight', height: 2.36, grade: dark(0.8, 0.95), rigidUnder: 0.3, sharp: 8,
    map: pts({ hips: [0, 112, -22], spine1: [0, 124, -22], spine2: [0, 136, -22], chest: [0, 149, -22], neck: [0, 171, -22], head: [0, 181, -20] },
      { shoulder: [5, 167, -22], arm: [18, 171, -23], fore: [31, 144, -25], hand: [43, 112, -20], thigh: [10, 113, -21], shin: [11.5, 62, -20], foot: [13.5, 11, -25], toe: [15, 4, -12] }),
    mats: [[/lezvie|hand_|^material$/, { grade: (i) => i.modulate({ brightness: 0.8, saturation: 0.35 }), metal: 0.75, rough: 0.5, size: 512 }]],
    gear: { hache: { file: 'hache', length: 1.5, grip: 0.3, flip: true } } },
  peste: { file: 'plague', pose: 'bind', cut: /Crow|grass|hisp|Smoke|Everything/, grade: dark(0.72, 0.7, 1.15), height: 2.25,
    map: { hips: /Pelvis/, spine1: /Belly/, spine2: ['spine1', 'chest', 0.5], chest: /b_Chest_/, neck: /b_Neck/, head: /b_Face/,
      ...sides(s => { const n = s === 'L' ? 'Right' : 'Left'; return { shoulder: new RegExp('Shoulder_' + n), arm: new RegExp('Arm_Upper_' + n), fore: new RegExp('Arm_Lower_' + n), hand: new RegExp('Hand_' + n), thigh: new RegExp(`Leg_${n}_Upper`, 'i'), shin: new RegExp(`Leg_${n}_Lower`, 'i'), foot: new RegExp('Foot_' + n), toe: ['+', 'foot' + s, [0, -0.045, 0.08]] }; }) },
    gear: { baton: { joint: /Staff/, length: 2.45, grip: 0.5 }, encensoir: { joint: /Accesoire/, length: 1.05, grip: 1, bone: 'handL', at: [0.08, -0.05, 0] } } },
  masque: { file: 'cultmask', pose: 'bind', map: bum, fingers: bumFingers, mats: [[/crosbow/, { cut: true }]], gear: { arbalete: { file: 'xbow', axes: [[0, 0, -1], [1, 0, 0], [0, -1, 0]], length: 1.15, grip: 0.36, hold: 'gun', at: [0.08, -0.03, 0.09] } } },
  // --- Les morts
  stele: { file: 'stelae', pose: 'bind', map: quick, height: 2.5, mats: [[/lambert1/, { double: true }]], gear: { lame: { from: /^Object_7$/, length: 2.75, grip: 0.2, flip: true } } },
  seigneur: { file: 'skelord', pose: 'bind', map: bum, fingers: bumFingers, height: 2.38, drop: [/scabbard/], mats: [[/cloth/, { double: true }]], gear: { epee: { from: /^sword_sword/, length: 1.55, grip: 0.11, flip: true } } },
  chevalier: { file: 'uknightJ', height: 2.4, grade: dark(1.5, 0.9, 1.0), rigidUnder: 0.25, mats: [[/knight/, { double: true }]],
    map: pts({ hips: [0, 1.13, -0.09], spine1: [0, 1.26, -0.09], spine2: [0, 1.38, -0.09], chest: [0, 1.52, -0.09], neck: [0, 1.76, -0.08], head: [0, 1.85, -0.05] },
      { shoulder: [0.06, 1.72, -0.09], arm: [0.22, 1.74, -0.1], fore: [0.4, 1.39, -0.08], hand: [0.55, 1.13, -0.01], thigh: [0.11, 1.12, -0.09], shin: [0.18, 0.52, -0.08], foot: [0.19, 0.13, -0.13], toe: [0.2, 0.03, 0.0] }),
    gear: { epee: { from: /^Sword/, length: 1.6, grip: 0.13, flip: true }, bouclier: { from: /^Shield/, length: 1.3, grip: 0.5, bone: 'handL', hold: 'shield', at: [-0.06, 0.08, 0] } } },
  culte: { file: 'cultist', pose: 'bind', map: bum, fingers: bumFingers, drop: [/smg/i], grade: dark(0.75, 0.75), gear: { faux: { file: 'faux', length: 2.3, grip: 0.45 } } },
  squelette: { file: 'skelanim', pose: 'bind', map: bip, fingers: /Finger/, grade: dark(0.6, 0.8, 1.25), height: 2.2,
    mats: [[/^(Helmet|Material|lambert|initial|Wood|Metal|.*[Ss]hield.*)/, { grade: (i) => i.modulate({ brightness: 0.45, saturation: 0.55 }), size: 512 }]],
    gear: { lame: { file: 'gsword', length: 1.3, grip: 0.12, flip: true }, casque: { file: 'vhelm', axes: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], length: 0.44, grip: 0.5, bone: 'head', hold: 'world', at: [0, 0.19, 0.03] },
      rondache: { file: 'vshield', length: 0.85, grip: 0.5, bone: 'handL', hold: 'shield', at: [-0.05, 0.08, 0.02], turn: [0, 180, 0] } } },
};

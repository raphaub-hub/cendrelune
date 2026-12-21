// Description des modèles : quelles articulations d'origine correspondent à notre squelette, quelles armes, quelles retouches.
const sides = (f) => Object.assign({}, ...['L', 'R'].map(s => Object.fromEntries(Object.entries(f(s)).map(([k, v]) => [k + s, v]))));
const bum = { hips: /^hips?_/, spine1: ['hips', 'spine2', 0.55], spine2: /^spine_/, chest: /^chest_\d+$/, neck: /^neck_/, head: /^head_\d+$/,
  ...sides(s => ({ shoulder: new RegExp(`^${s}_shoulder`), arm: new RegExp(`^${s}_arm`), fore: new RegExp(`^${s}_elbow`), hand: new RegExp(`^${s}_wrist`), thigh: new RegExp(`^${s}_leg`), shin: new RegExp(`^${s}_knee`), foot: new RegExp(`^${s}_ankle`), toe: new RegExp(`^${s}_foot`) })) };
const bumFingers = /^[LR]_(thumb|point|middle|ring|pink)/;
const quick = { hips: /_Hips_/, spine1: /_Spine_/, spine2: /_Spine1_/, chest: /_Spine2_/, neck: /_Neck_/, head: /_Head_/,
  ...sides(s => { const n = s === 'L' ? 'Left' : 'Right'; return { shoulder: new RegExp(n + 'Shoulder'), arm: new RegExp(n + 'Arm'), fore: new RegExp(n + 'ForeArm'), hand: new RegExp(n + 'Hand'), thigh: new RegExp(n + 'UpLeg'), shin: new RegExp(n + 'Leg'), foot: new RegExp(n + 'Foot'), toe: new RegExp(n + 'ToeBase') }; }) };
const bip = { hips: /Pelvis/, spine1: /Spine_/, spine2: /Spine1/, chest: /Spine2/, neck: /Neck1/, head: /Head1/,
  ...sides(s => ({ shoulder: new RegExp(s + '_Clavicle'), arm: new RegExp(s + '_UpperArm'), fore: new RegExp(s + '_Forearm'), hand: new RegExp(s + '_Hand'), thigh: new RegExp(s + '_Thigh'), shin: new RegExp(s + '_Calf'), foot: new RegExp(s + '_Foot'), toe: new RegExp(s + '_Toe0') })) };
const mixa = { hips: /:Hips_/, spine1: /:Spine_/, spine2: /:Spine1_/, chest: /:Spine2_/, neck: /:Neck_/, head: /:Head_/,
  ...sides(s => { const n = s === 'L' ? 'Left' : 'Right'; return { shoulder: new RegExp(n + 'Shoulder'), arm: new RegExp(':' + n + 'Arm_'), fore: new RegExp(n + 'ForeArm'), hand: new RegExp(n + 'Hand_'), thigh: new RegExp(n + 'UpLeg'), shin: new RegExp(':' + n + 'Leg_'), foot: new RegExp(n + 'Foot_'), toe: new RegExp(n + 'ToeBase') }; }) };
const pts = (c, f) => ({ ...c, ...sides(s => Object.fromEntries(Object.entries(f).map(([k, [x, y, z]]) => [k, [s === 'L' ? x : -x, y, z]]))) });
/** bras ballants près des cuisses : chaque sommet suit soit le bras, soit la jambe, jamais un mélange des deux (sinon la peau s'étire entre la main et le genou) */
const apart = (x, w) => { const best = w.reduce((a, b) => (b[1] > a[1] ? b : a)), arm = /^(fore|hand)/.test(best[0]), leg = /^(thigh|shin|foot|toe|hips)/.test(best[0]);
  for (const e of w) if ((arm && /^(thigh|shin|foot|toe|hips)/.test(e[0])) || (leg && /^(fore|hand)/.test(e[0]))) e[1] *= 1e-6; };
const dark = (b, s, c = 1.08) => (i) => i.modulate({ brightness: b, saturation: s }).linear(c, 128 * (1 - c) * 0.6);

// --- Peinture : bleu roi, or, blanc et pourpre pour les vivants ; os, violet, bronze et feu vert pour les morts
const BLEU = '#173a9c', OR = '#d1932a', ACIER = '#a4abb8', BLANC = '#d9d0bb', POURPRE = '#980d20', CUIR = '#59341a', OS = '#cfb57c', VIOLET = '#4d1d94', BRONZE = '#a5642c', TURQUOISE = '#17756c', FEU = '#39ff8e', NOIR = '#24222e';
const metal = (h, s, v, m) => m > 0.5, or = { c: OR, m: 1, r: 0.32 }, acier = { c: ACIER, m: 1, r: 0.36 };
const PEINTURE = {
  paladin: { '^paladin$': [{ si: metal, ...or }, { si: (h, s, v, m, y) => y < 0.5, c: NOIR, m: 0 }, { c: BLEU, m: 0, r: 0.75 }], cloth: [{ c: '#2450c4', m: 1, r: 0.42 }], weapons: [{ si: metal, c: '#dfe6f2', m: 1, r: 0.25 }, { c: POURPRE, m: 0, r: 0.6 }] },
  soldat: { helmet: [{ si: metal, ...acier }, { c: CUIR, m: 0 }], body: [{ si: metal, ...acier }, { si: (h, s) => s > 0.28 && h < 60, c: CUIR, m: 0 }, { si: (h, s, v, m, y) => y < 0.46, c: NOIR, m: 0 }, { c: BLEU, m: 0, r: 0.8 }], weapons: [{ si: metal, ...acier }, { c: CUIR, m: 0 }], Crusader: [{ si: metal, ...or }, { si: (h, s) => s > 0.16, c: OR, m: 1, r: 0.35 }, { si: (h, s, v) => v > 0.45, c: BLEU, m: 0, r: 0.5 }, { c: CUIR, m: 0 }] },
  cuirasse: { initialShading: [{ si: (h, s, v, m, y, x) => s > 0.5 && x > 0.2, c: CUIR, m: 0 }, { si: (h, s, v) => s > 0.5, c: POURPRE, m: 0, r: 0.75 }, { si: (h, s, v) => v > 0.5, c: OR, m: 1, r: 0.35 }, { si: (h, s, v) => v > 0.22, c: '#cfd2da', m: 0.9, r: 0.34 }, { c: BLEU, m: 0, r: 0.7 }], 'lezvie|hand_|^material$': [{ si: (h, s, v) => s > 0.2 && h < 50, c: OR, m: 1, r: 0.35 }, { si: (h, s, v) => v < 0.16, c: CUIR, m: 0 }, { c: ACIER, m: 1, r: 0.3 }] },
  peste: { Default: [{ si: (h, s, v) => h > 62 && h < 110 && v > 0.55 && s > 0.45, c: '#ffc23a', m: 0, feu: 1 }, { si: (h, s, v) => h > 38 && h < 90 && s > 0.2 && v < 0.62, c: POURPRE, m: 0, r: 0.8 }, { si: (h) => h > 170 && h < 270, c: BLEU, m: 0, r: 0.7 }, { si: (h, s, v) => v > 0.5 && s < 0.5, c: BLANC, m: 0 }, { c: '#9a6630', m: 0.4, r: 0.5 }] },
  masque: { plaguemask: [{ si: (h, s, v) => v < 0.06, c: NOIR, m: 0 }, { c: OR, m: 1, r: 0.4 }], cultistbody: [{ si: (h, s, v) => v > 0.2 || (s > 0.4 && v > 0.15), c: CUIR, m: 0, r: 0.75 }, { si: (h, s, v, m, y) => y < 0.36, c: NOIR, m: 0, r: 0.8 }, { c: BLEU, m: 0, r: 0.85 }], crosbow: [{ si: metal, ...acier }, { c: CUIR, m: 0 }] },
  stele: { lambert1: [{ si: (h, s, v) => (h < 14 || h > 335) && s > 0.35, c: VIOLET, m: 0, r: 0.8 }, { si: (h, s, v) => h > 22 && h < 52 && s > 0.32 && v > 0.3, ...or }, { si: (h, s, v, m) => m > 0.6, c: '#6f7fa6', m: 1, r: 0.4 }, { si: (h, s, v) => v > 0.45, c: OS, m: 0 }, { si: (h, s, v) => h > 180 && h < 330, c: VIOLET, m: 0 }, { brut: true, gain: 1.2 }], lambert2: [{ si: (h, s, v) => (h < 16 || h > 335) && s > 0.45 && v < 0.5, c: FEU, m: 0, feu: 0.8, k: 1.4 }, { si: (h, s) => h > 18 && h < 55 && s > 0.25, ...or }, { c: '#8fa3c8', m: 1, r: 0.3 }] },
  seigneur: { body: [{ si: metal, c: BRONZE, m: 1, r: 0.4 }, { si: (h, s, v, m, y) => y < 0.2, c: CUIR, m: 0 }, { c: '#2a1550', m: 0, r: 0.75 }], cloth: [{ c: VIOLET, m: 0, r: 0.85 }], helmet: [{ si: (h, s, v, m) => v < 0.1, c: FEU, m: 0, feu: 1 }, { c: OS, m: 0, r: 0.6, k: 1.2 }], sword: [{ si: metal, c: '#9fb4d8', m: 1, r: 0.28 }, { c: NOIR, m: 0 }] },
  chevalier: { knight: [{ si: (h, s, v) => (h < 18 || h > 340) && s > 0.35, c: '#d2571c', m: 0.3, r: 0.8 }, { si: (h, s, v) => h > 22 && h < 60 && s > 0.3, c: BRONZE, m: 1, r: 0.45 }, { c: TURQUOISE, m: 0.8, r: 0.42 }] },
  culte: { cultistbody: [{ si: (h, s, v) => v > 0.36 && s > 0.35, c: OR, m: 0.6, r: 0.5 }, { c: VIOLET, m: 0, r: 0.85 }], cultisthead: [{ c: '#b9c49a', m: 0, r: 0.6 }], Grimm: [{ si: (h, s, v) => h > 160 && h < 200 && v > 0.45, c: FEU, m: 0, feu: 0.9, k: 1.3 }, { c: '#55406e', m: 1, r: 0.4 }] },
  squelette: { Skeleton: [{ si: (h, s, v) => v > 0.05, c: OS, m: 0, r: 0.65, k: 1.15 }, { c: '#1b140d', m: 0 }], '^01': [{ si: (h, s) => s > 0.4, c: BRONZE, m: 1, r: 0.4 }, { c: '#9fd8c0', m: 1, r: 0.3, feu: 0.12, lueur: FEU }], rig_posed: [{ si: (h, s, v, m) => m > 0.4, c: BRONZE, m: 1, r: 0.42 }, { c: VIOLET, m: 0, r: 0.8 }], lambert3: [{ c: VIOLET, m: 0, r: 0.75 }], 'lambert[12]': [{ c: BRONZE, m: 1, r: 0.42 }] },
};

export const FIGS = {
  // --- Les vivants
  paladin: { pose: 'bind', map: bum, fingers: bumFingers, drop: [/shortsword/, /scabbard/i], height: 2.42, gear: { epee: { from: /^bastardsword/, length: 1.75, grip: 0.11, flip: true } } },
  soldat: { pose: 'bind', map: bum, fingers: bumFingers, drop: [/pistol/i, /^knife/],
    gear: { epee: { file: 'paladin', pick: /^shortsword/, length: 1.3, grip: 0.11, flip: true }, bouclier: { file: 'bouclier', length: 1.05, grip: 0.5, bone: 'handL', hold: 'shield', at: [-0.05, 0.08, 0.02], turn: [0, 180, 180] } },
    mats: [[/Crusader/, {}]] },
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
  // --- La Horde (orcs et gobelins)
  // modèle voûté, jambe droite devant, poing droit serré sur le couperet : articulations relevées au gabarit (tools/gabarit.mjs)
  chef: { file: 'orcchef', height: 2.75, rigidUnder: 0.25, up: true, rule: apart, sever: true,
    map: { hips: [0, 1.12, -0.88], spine1: [0, 1.3, -0.9], spine2: [0, 1.47, -0.88], chest: [0, 1.63, -0.82], neck: [0, 1.82, -0.62], head: [0, 1.9, -0.42],
      shoulderL: [0.12, 1.8, -0.74], armL: [0.45, 1.85, -0.76], foreL: [0.69, 1.45, -1.05], handL: [0.64, 0.98, -0.8], thighL: [0.17, 1.1, -0.95], shinL: [0.25, 0.6, -0.88], footL: [0.32, 0.18, -1.2], toeL: [0.33, 0.04, -1.0],
      shoulderR: [-0.12, 1.8, -0.7], armR: [-0.45, 1.85, -0.66], foreR: [-0.7, 1.42, -0.74], handR: [-0.69, 1.08, -0.38], thighR: [-0.17, 1.1, -0.8], shinR: [-0.28, 0.62, -0.62], footR: [-0.33, 0.2, -0.72], toeR: [-0.33, 0.04, -0.4] },
    gear: { couperet: { from: /varrok/, length: 1.7, grip: 0.17 } } },
  // voûté aussi, jambe gauche devant, bâton dans la main droite (millimètres)
  chaman: { file: 'orcchaman', height: 2.6, rigidUnder: 0.2, up: true, rule: apart, sever: true,
    map: { hips: [0, 560, -430], spine1: [0, 650, -440], spine2: [0, 740, -440], chest: [0, 830, -420], neck: [0, 930, -330], head: [0, 990, -230],
      shoulderL: [80, 900, -440], armL: [290, 905, -480], foreL: [360, 670, -510], handL: [360, 450, -485], thighL: [110, 540, -430], shinL: [200, 330, -330], footL: [212, 100, -430], toeL: [215, 25, -260],
      shoulderR: [-80, 900, -420], armR: [-280, 900, -470], foreR: [-360, 760, -330], handR: [-400, 690, -160], thighR: [-110, 540, -440], shinR: [-160, 330, -490], footR: [-196, 100, -560], toeR: [-196, 25, -380] },
    gear: { baton: { from: /posoh/, length: 3.0, grip: 0.4 } } },
  guerrier: { file: 'orcbrute', pose: 'bind', height: 2.5, drop: [/pCylinder/], gear: { cimeterre: { from: /^Object_178$/, length: 1.25, grip: 0.12 } }, fingers: /^[LR](thumb|index|middle|ring|pinky)/,
    map: { hips: /^Hips_/, spine1: /^Waist_/, spine2: /^Mid_/, chest: /^Chest_03$/, neck: /^Neck_04$/, head: /^Head_/,
      ...sides(s => ({ shoulder: new RegExp(`^${s}clavicle_0\\d+$`), arm: new RegExp(`^${s}shoulder_0\\d+$`), fore: new RegExp(`^${s}elbow_`), hand: new RegExp(`^${s}wrist_`), thigh: new RegExp(`^${s}thigh_`, 'i'), shin: new RegExp(`^${s}knee_`, 'i'), foot: new RegExp(`^${s}ankle_`, 'i'), toe: new RegExp(`^${s}foot_`) })) } },
  lanceur: { file: 'gobcornu', pose: 'bind', height: 1.75, drop: [/lambert3/], fingers: /finger|Thumb/,
    map: { hips: /^B_Pelvis_/, spine1: /^B_Spine_1_/, spine2: ['spine1', 'chest', 0.5], chest: /^B_Spine_2_/, neck: /^B_Neck_/, head: /^B_Head_0/,
      ...sides(s => ({ shoulder: new RegExp(`^B_Clavicle_${s}_`), arm: new RegExp(`^B_Arm_${s}_`), fore: new RegExp(`^B_Forearm_${s}_\\d`), hand: new RegExp(`^B_Hand_${s}_`), thigh: new RegExp(`^B_leg_${s}_1_`), shin: new RegExp(`^B_leg_${s}_2_`), foot: new RegExp(`^B_Foot_${s}_`), toe: new RegExp(`^B_Toe_${s}_0`) })) },
    gear: { lance: { file: 'spear', length: 1.9, grip: 0.45 } } },
  brute: { file: 'orcbras', pose: 'bind', height: 2.85, map: mixa, tris: 14000, gear: { masse: { file: 'mace', axes: [[0, -1, 0], [1, 0, 0], [0, 0, 1]], length: 1.75, grip: 0.12 } } },
};
for (const [k, p] of Object.entries(PEINTURE)) FIGS[k].peinture = p;

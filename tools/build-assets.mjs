// Allège et regroupe les packs KayKit (CC0) : node tools/build-assets.mjs <dossier contenant les packs>
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, meshopt, mergeDocuments, unpartition, joinPrimitives } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const src = process.argv[2];
if (!src) throw new Error('Indiquer le dossier des packs KayKit');
const out = 'public/models';
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const ADV = `${src}/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures`;
const SKE = `${src}/KayKit-Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons`;
const HAL = `${src}/KayKit-Halloween-Bits-1.0/addons/kaykit_halloween_bits/Assets/gltf`;
const DUN = `${src}/KayKit-Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf`;
const dropAnim = a => {
  a.listChannels().forEach(c => c.dispose());
  a.listSamplers().forEach(x => x.dispose());
  a.dispose();
};
const size = f => (fs.statSync(f).size / 1024).toFixed(0) + ' Ko';

// --- Personnages (sans animations, sans accessoires inutilisés)
const chars = {
  Knight: [ADV, ['1H_Sword', 'Spike_Shield', 'Knight_Helmet', 'Knight_Cape']],
  Barbarian: [ADV, ['2H_Axe', 'Barbarian_Hat', 'Barbarian_Cape']],
  Mage: [ADV, ['2H_Staff', 'Mage_Hat', 'Mage_Cape']],
  Rogue_Hooded: [ADV, ['2H_Crossbow', 'Rogue_Cape']],
  Skeleton_Warrior: [SKE, null], Skeleton_Mage: [SKE, null],
  Skeleton_Rogue: [SKE, null], Skeleton_Minion: [SKE, null],
};
for (const [name, [root, keep]] of Object.entries(chars)) {
  const doc = await io.read(`${root}/Characters/gltf/${name}.glb`);
  doc.getRoot().listAnimations().forEach(dropAnim);
  if (keep) for (const n of doc.getRoot().listNodes())
    if (n.getMesh() && !n.getSkin() && !keep.includes(n.getName())) n.dispose();
  const byMat = new Map();
  for (const n of doc.getRoot().listNodes()) if (n.getMesh() && n.getSkin())
    for (const p of n.getMesh().listPrimitives()) { const k = p.getMaterial(); if (!byMat.has(k)) byMat.set(k, []); byMat.get(k).push([n, p]); }
  const skinned = [...new Set([...byMat.values()].flat().map(([n]) => n))], skin = skinned[0].getSkin(), holder = skinned[0].getParentNode();
  for (const [m, list] of byMat) {
    const prim = joinPrimitives(list.map(([, p]) => { for (const t of p.listTargets()) p.removeTarget(t); return p; }));
    const node = doc.createNode(name + '_' + m.getName()).setSkin(skin).setMesh(doc.createMesh(m.getName()).addPrimitive(prim));
    holder.addChild(node);
  }
  skinned.forEach(n => n.dispose());
  await doc.transform(prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${out}/${name}.glb`, doc);
  console.log(name, size(`${out}/${name}.glb`));
}

// --- Animations communes aux huit personnages
const ANIMS = ['Idle', 'Idle_B', 'Idle_Combat', '2H_Melee_Idle', 'Running_A', 'Running_B', 'Walking_A', 'Walking_D_Skeletons',
  '1H_Melee_Attack_Chop', '1H_Melee_Attack_Jump_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Stab',
  '2H_Melee_Attack_Chop', '2H_Melee_Attack_Spin', '2H_Melee_Attack_Slice', '2H_Ranged_Aiming', '2H_Ranged_Shoot', '2H_Ranged_Reload',
  'Spellcast_Raise', 'Spellcast_Shoot', 'Spellcast_Long', 'Block', 'Block_Hit', 'Blocking', 'Hit_A', 'Hit_B',
  'Death_A', 'Death_B', 'Death_C_Skeletons', 'Death_C_Skeletons_Resurrect', 'Cheer', 'Taunt', 'Taunt_Longer', 'Spawn_Ground_Skeletons', 'Dodge_Backward'];
{
  const doc = await io.read(`${SKE}/Characters/gltf/Skeleton_Warrior.glb`);
  const have = doc.getRoot().listAnimations().map(a => a.getName());
  for (const a of ANIMS) if (!have.includes(a)) console.warn('animation absente', a);
  doc.getRoot().listAnimations().forEach(a => { if (!ANIMS.includes(a.getName())) dropAnim(a); });
  for (const n of doc.getRoot().listNodes()) if (n.getMesh()) n.dispose();
  await doc.transform(resample(), prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${out}/anims.glb`, doc);
  console.log('anims', size(`${out}/anims.glb`));
}

// --- Décors et armes, regroupés dans un seul fichier
const find = (dir, n) => [`${dir}/${n}.gltf`, `${dir}/${n}.gltf.glb`, `${dir}/${n}.glb`].find(f => fs.existsSync(f));
const list = {
  [HAL]: ['arch', 'arch_gate', 'crypt', 'fence', 'fence_broken', 'fence_pillar', 'fence_pillar_broken', 'gravemarker_A', 'gravemarker_B',
    'gravestone', 'grave_A', 'grave_A_destroyed', 'grave_B', 'lantern_standing', 'post_lantern', 'post_skull', 'pillar', 'shrine_candles',
    'skull', 'skull_candle', 'ribcage', 'bone_A', 'bone_B', 'tree_dead_large', 'tree_dead_medium', 'tree_dead_small',
    'tree_pine_orange_large', 'tree_pine_orange_medium', 'tree_pine_orange_small', 'candle_triple', 'coffin'],
  [DUN]: ['wall_broken', 'wall_cracked', 'wall_half', 'column', 'rubble_large', 'rubble_half', 'barrier_half', 'banner_patternA_blue',
    'banner_patternA_red', 'sword_shield_broken', 'candle_lit', 'coin_stack_medium', 'bottle_A_brown'],
  [`${SKE}/Assets/gltf`]: ['Skeleton_Axe', 'Skeleton_Blade', 'Skeleton_Crossbow', 'Skeleton_Shield_Large_A', 'Skeleton_Shield_Small_A', 'Skeleton_Staff', 'Skeleton_Arrow'],
};
let all = null;
for (const [dir, names] of Object.entries(list)) for (const n of names) {
  const f = find(dir, n);
  if (!f) { console.warn('décor absent', n); continue; }
  const d = await io.read(f);
  const scene = d.getRoot().listScenes()[0];
  const wrap = d.createNode('P_' + n);
  for (const c of scene.listChildren()) { scene.removeChild(c); wrap.addChild(c); }
  scene.addChild(wrap);
  const b = getBounds(scene);
  console.log(n.padEnd(26), b.max.map((v, i) => (v - b.min[i]).toFixed(2)).join(' x '), ' bas', b.min[1].toFixed(2));
  if (!all) { all = d; continue; }
  mergeDocuments(all, d);
  const [first, ...rest] = all.getRoot().listScenes();
  for (const s of rest) { for (const c of s.listChildren()) first.addChild(c); s.dispose(); }
}
await all.transform(dedup(), prune({ keepLeaves: true }), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(`${out}/props.glb`, all);
console.log('props', size(`${out}/props.glb`), all.getRoot().listTextures().map(t => t.getName() + ':' + t.getImage().length));

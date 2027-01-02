// Lê o personagem salvo pela calculadora (localStorage) e o coloca em S. Usado pelas páginas de pets e de pontos.
// Usa globais de data.js, calc-core.js e boss.js, ainda scripts comuns.
const CALC_STORE='veldrass-calc-v1';
const readStore=k=>{ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } };
const num=(v,max)=>{ const n=Number(v); return isFinite(n)&&n>=0&&n<=max?n:null; };

function loadCharacter(o){
  if(!o||typeof o!=='object') return false;
  if(CLASSES[o.cls]) S.cls=o.cls;
  if(DATA.hunts[o.hunt]) S.hunt=o.hunt;
  ['level','weapon','magic','magicBonus','dmgPct','critChance','critMult','atkSpeed','itemsDef','shield','shieldBonus','defPct','huntEff','stock','potionEff','amuletEff','xpGlobal','lootRate','boostXp','boostLoot','petLevel','petStars']
    .forEach(k=>{ const n=num(o[k],10000000); if(n!==null) S[k]=n; });
  S.fragments=!!o.fragments;
  if(FOODS[o.huntFood]) S.huntFood=o.huntFood;
  if(PETS[o.petRarity]) S.petRarity=o.petRarity;
  if(Array.isArray(o.petKeys)) S.petKeys=o.petKeys.filter(k=>PET_BONUS[k]);
  if(o.active==='A'||o.active==='B') S.active=o.active;
  ['A','B'].forEach(id=>['atk','def','hp','pas'].forEach(k=>{ const n=num(o[id]&&o[id][k],10000); if(n!==null) S[id][k]=n; }));
  resetMarks();
  if(monsKeys().includes(o.boostMon)) S.boostMon=o.boostMon;
  monsKeys().forEach(m=>{ const src=o.marks&&o.marks[m]; if(!src) return;
    [...MARK_TYPES,'stage'].forEach(t=>{ const n=num(src[t],t==='stage'?5:3); if(n!==null) S.A.marks[m][t]=Math.floor(n); }); });
  applyPet();
  return true;
}

export { CALC_STORE, readStore, num, loadCharacter };

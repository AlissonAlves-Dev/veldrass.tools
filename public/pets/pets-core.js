// Comparação de dois pets: PvE (caçada, com o núcleo da calculadora) e PvP (Grand Arena).
// Depende de data.js, calc-core.js e boss.js. Sem acesso ao DOM: é coberto por pets.test.mjs.

// config/game.php (arena, battle) e GrandArenaService (resolveStrike, advanceBattle).
const ARENA = Object.freeze({defenseEffectiveness:0.32, damageMultiplier:0.20, missChance:0.06, critCap:0.55, maxSeconds:120});

// Equipa um pet em S, roda fn() e devolve o pet anterior.
function withPet(pet, fn){
  const keys=['petRarity','petLevel','petStars','petKeys'], old=keys.map(k=>S[k]);
  const put=v=>{ keys.forEach((k,i)=>{ S[k]=v[i]; }); applyPet(); };
  put([pet.rarity,pet.level,pet.stars,[...pet.keys]]);
  try{ return fn(); } finally{ put(old); }
}

function petPve(pet, scId, N){
  return withPet(pet, ()=>{
    const m=metrics(S[scId], RULES.cycleOverheadSec, N), H=RULES.maxHuntHours;
    const cf=countFoods(m.r, FOODS[S.huntFood].heal, m.dv.maxHp), life=petFoodsOver(cf, m.encH*m.r.actsPerEnc, H);
    return {killsH:m.killsH, xpH:m.xpH, goldH:m.totalGoldH, damage:m.dv.D, defense:m.dv.effDef,
      deathsH:cf.playerDeaths*m.encH, foods:cf.player*m.encH*H+life.foods, petLifeH:life.lifeHours, petHp:m.r.petMaxHp, petDef:m.r.petOwnDef};
  });
}

// Atributos do personagem na arena com o pet equipado. A arena não soma agilidade nem pontos de arena aqui:
// são iguais nos dois lados.
function arenaFighter(pet, scId){
  // "Power" (CharacterCombatPowerService): atributos sem pet + poder do pet (as skills do pet não entram no poder do pet).
  const bare=withPet({rarity:'none',level:0,stars:0,keys:[]}, ()=>{ const dv=derive(S[scId]);
    return dv.D+dv.effDef*0.8+S.atkSpeed*1.5+S.critChance*2+S.critMult*0.3; });
  return withPet(pet, ()=>{
    const dv=derive(S[scId]);
    const petPower=Math.round(S.petAtk+S.petDef*0.8+S.petSpeed*1.5+S.petCrit*2+S.petCritDmg*0.3);
    return {attack:dv.D, defense:dv.effDef, hp:dv.maxHp, taken:CLS().taken, actionMs:dv.actionMs,
      critChance:Math.min(ARENA.critCap,(S.critChance+S.petCrit)/100), critMult:(S.critMult+S.petCritDmg)/100,
      power:Math.round(bare)+petPower};
  });
}

// Um golpe da arena. Passivas de classe não valem na arena.
function arenaStrike(att, def, rnd){
  if(rnd()<ARENA.missChance) return 0;
  const base=Math.round(att.attack*(82+Math.floor(rnd()*37))/100);
  const extra=Math.max(1,Math.round(att.power*(8+Math.floor(rnd()*7))/1000));
  let dmg=Math.max(1,Math.round(Math.max(1,base+extra-Math.floor(def.defense*ARENA.defenseEffectiveness))*ARENA.damageMultiplier));
  if(rnd()<att.critChance) dmg=Math.max(1,Math.ceil(dmg*att.critMult));
  return Math.max(1,Math.ceil(dmg*def.taken));
}

// Um round: cada lado age no próprio intervalo; no mesmo instante os dois golpeiam. Aos 120 s vence quem tem mais HP.
function arenaRound(a, b, rnd){
  let ha=a.hp, hb=b.hp, na=1, nb=1;
  const coin=()=>rnd()<0.5?1:0;
  for(;;){
    const ta=na*a.actionMs, tb=nb*b.actionMs, t=Math.min(ta,tb);
    if(t>ARENA.maxSeconds*1000) break;
    if(ta===t){ hb-=arenaStrike(a,b,rnd); na++; }
    if(tb===t){ ha-=arenaStrike(b,a,rnd); nb++; }
    if(ha<=0||hb<=0) return ha>0?1:(hb>0?0:coin());
  }
  return ha>hb?1:(hb>ha?0:coin());
}

// Duelo espelho: o mesmo personagem com o pet 1 contra ele mesmo com o pet 2. Melhor de 3.
function petArena(pet1, pet2, scId, N=20000){
  const a=arenaFighter(pet1,scId), b=arenaFighter(pet2,scId), rnd=mulberry32(20261207);
  let wins=0; for(let i=0;i<N;i++) wins+=arenaRound(a,b,rnd);
  const p=wins/N;
  return {a, b, round:p, match:p*p*(3-2*p)};
}

// Vencedor: 1, 2 ou 0 (empate técnico).
const pvpWinner = r => r.match>0.52 ? 1 : (r.match<0.48 ? 2 : 0);

// PvE, em ordem: morrer menos; mais XP/h (diferença acima de 0,5%); gastar menos comida.
function pveWinner(a, b){
  if(Math.abs(a.deathsH-b.deathsH)>0.1) return {win:a.deathsH<b.deathsH?1:2, why:'o personagem morre menos'};
  if(Math.abs(a.xpH-b.xpH)>Math.max(a.xpH,b.xpH)*0.005) return {win:a.xpH>b.xpH?1:2, why:'rende mais XP por hora'};
  if(Math.abs(a.foods-b.foods)>=Math.max(1,Math.max(a.foods,b.foods)*0.02)) return {win:a.foods<b.foods?1:2, why:'o XP por hora é praticamente igual e gasta menos comida'};
  return {win:0, why:'XP por hora e comida praticamente iguais'};
}

// ---------- upgrade (estrelas) e fusão ----------
// config/pets.php: chance de cada estrela e passos da fusão. O item da estrela é consumido mesmo quando falha.
const STAR_CHANCES = Object.freeze([70,60,50,40,30]);
const NEXT_RARITY = Object.freeze({Uncommon:'Rare', Rare:'Epic', Epic:'Legendary'});
const itemsToMaxStars = stars => STAR_CHANCES.slice(stars).reduce((a,c)=>a+100/c, 0); // média

// Ordena os 7 status pelo que cada um rende sozinho num pet dessa raridade e nível. goal: 'pve' ou 'pvp'.
function rankStats(rarity, level, stars, goal, scId){
  const make = keys => ({rarity, level, stars, keys});
  const rows = Object.keys(PET_BONUS).map(k=>{
    if(goal==='pvp') return {k, main:petArena(make([k]), make([]), scId, 4000).round, tie:0};
    const r=petPve(make([k]), scId, 6000);
    // XP/h em faixas de 0,5%: abaixo disso é ruído, e desempata quem morre menos e gasta menos comida.
    return {k, main:r.xpH, tie:-(r.deathsH*1000+r.foods)};
  });
  const best=Math.max(...rows.map(r=>r.main)), step=goal==='pve'?best*0.005:0.005;
  const base=Math.min(...rows.map(r=>r.main));
  rows.forEach(r=>{ r.band=Math.round((r.main-base)/(step||1)); });
  return rows.sort((a,b)=>b.band-a.band || b.tie-a.tie);
}

// O pet é boa base de fusão? Os status do principal ficam para sempre, então todos deveriam estar entre os melhores.
function fusionAdvice(pet, ranking){
  const order=ranking.map(r=>r.k), top=order.slice(0, pet.keys.length);
  const weak=pet.keys.filter(k=>!top.includes(k));
  return {grade: weak.length===0?'ideal':(weak.length===1?'bom':'ruim'), weak, missing:order.filter(k=>!pet.keys.includes(k))};
}

// Chance de a fusão passar o status desejado: sorteio entre os status do parceiro que o principal não tem;
// se ele não tiver nenhum novo, entre todos os que faltam (PetService::rollInheritedBonusKey).
function inheritChance(mainKeys, partnerKeys, wanted){
  let c=partnerKeys.filter(k=>!mainKeys.includes(k));
  if(!c.length) c=Object.keys(PET_BONUS).filter(k=>!mainKeys.includes(k));
  return c.includes(wanted) ? 1/c.length : 0;
}

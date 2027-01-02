// Comparação de dois pets: PvE (caçada, com o núcleo da calculadora) e PvP (Grand Arena).
// Usa globais de data.js, calc-core.js e boss.js (ainda scripts comuns). Sem acesso ao DOM: é coberto por pets.test.mjs.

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

// Atributos na arena do personagem que está em S, com o cenário sc e o pet já aplicado em S.
// "Power" (CharacterCombatPowerService): atributos sem pet + poder do pet (as skills do pet não entram no poder do pet).
// A arena não soma agilidade nem pontos de arena aqui.
function fighterFromState(sc){
  const petFields=Object.values(PET_BONUS).map(b=>b.field), pet=petFields.map(f=>S[f]);
  petFields.forEach(f=>{ S[f]=0; });
  const dvBare=derive(sc), bare=dvBare.D+dvBare.effDef*0.8+S.atkSpeed*1.5+S.critChance*2+S.critMult*0.3;
  petFields.forEach((f,i)=>{ S[f]=pet[i]; });
  const dv=derive(sc);
  const petPower=Math.round(S.petAtk+S.petDef*0.8+S.petSpeed*1.5+S.petCrit*2+S.petCritDmg*0.3);
  return {attack:dv.D, defense:dv.effDef, hp:dv.maxHp, taken:CLS().taken, actionMs:dv.actionMs,
    critChance:Math.min(ARENA.critCap,(S.critChance+S.petCrit)/100), critMult:(S.critMult+S.petCritDmg)/100,
    power:Math.round(bare)+petPower};
}
const arenaFighter = (pet, scId) => withPet(pet, ()=>fighterFromState(S[scId]));

// Oponente fictício "no máximo": Guerreiro com os melhores itens do jogo (conjunto demonsteel lendário, nível 70, e amuleto
// demoníaco). Nível e skills não têm teto no jogo, então são valores altos escolhidos aqui. O pet dele tem os 7 status
// de uma vez, o que o jogo não permite (um lendário tem 5).
const MAX_OPPONENT = Object.freeze({
  character:Object.freeze({cls:'warrior', level:200, weapon:231, magic:120, magicBonus:26, dmgPct:0, critChance:8, critMult:155, atkSpeed:0,
    itemsDef:192, shield:120, shieldBonus:6, defPct:0}),
  points:Object.freeze({atk:40, def:40, hp:0, pas:0}),
  pet:Object.freeze({rarity:'Legendary', level:100, stars:5})
});
function maxOpponent(){
  const old={...S}, {character, points, pet}=MAX_OPPONENT;
  try{
    Object.assign(S, character);
    const values=petBonusValues(pet.rarity, pet.level+pet.stars*10, Object.keys(PET_BONUS));
    Object.entries(PET_BONUS).forEach(([k,b])=>{ S[b.field]=values[k]; });
    return fighterFromState(points);
  } finally{ Object.assign(S, old); }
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
// Devolve 1 se `a` vence. Em `sum` acumula a fração de vida tirada de `b`, a que sobrou de `a` e a duração.
function arenaRound(a, b, rnd, sum){
  let ha=a.hp, hb=b.hp, na=1, nb=1, end=ARENA.maxSeconds*1000;
  const coin=()=>rnd()<0.5?1:0;
  for(;;){
    const ta=na*a.actionMs, tb=nb*b.actionMs, t=Math.min(ta,tb);
    if(t>ARENA.maxSeconds*1000) break;
    if(ta===t){ hb-=arenaStrike(a,b,rnd); na++; }
    if(tb===t){ ha-=arenaStrike(b,a,rnd); nb++; }
    if(ha<=0||hb<=0){ end=t; break; }
  }
  if(sum){ sum.dealt+=1-Math.max(0,hb)/b.hp; sum.left+=Math.max(0,ha)/a.hp; sum.seconds+=end/1000; }
  if(ha<=0||hb<=0) return ha>0?1:(hb>0?0:coin());
  return ha>hb?1:(hb>ha?0:coin());
}

// O personagem do jogador com o pet contra o oponente máximo. Melhor de 3.
// A mesma semente para todos os pets: a diferença vem do pet, não da sorte.
function petArena(pet, scId, N=20000){
  const me=arenaFighter(pet,scId), foe=maxOpponent(), rnd=mulberry32(20261207), sum={dealt:0,left:0,seconds:0};
  let wins=0; for(let i=0;i<N;i++) wins+=arenaRound(me,foe,rnd,sum);
  const p=wins/N;
  return {me, foe, round:p, match:p*p*(3-2*p), dealt:sum.dealt/N, left:sum.left/N, seconds:sum.seconds/N};
}

// Vencedor: 1, 2 ou 0 (empate técnico).
// PvP, em ordem: vencer mais; tirar mais vida do oponente; terminar com mais vida (os textos "why" não aparecem na página). Diferença menor que 1% é ruído.
function pvpWinner(a, b){
  if(Math.abs(a.match-b.match)>0.02) return {win:a.match>b.match?1:2, why:'vence o oponente mais vezes'};
  const differs=(x,y)=>Math.abs(x-y)>Math.max(x,y)*0.01;
  if(differs(a.dealt,b.dealt)) return {win:a.dealt>b.dealt?1:2, why:'tira mais vida do oponente'};
  if(differs(a.left,b.left)) return {win:a.left>b.left?1:2, why:'termina a luta com mais vida'};
  return {win:0, why:'resultado praticamente igual contra o oponente'};
}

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

// Ordena os 7 status pelo que cada um rende sozinho. goal: 'pve' ou 'pvp'.
// Uma só ordem para qualquer raridade e nível: o status herdado fica no pet até o Lendário, então recomendar e avaliar
// precisam usar a mesma régua. A média de três níveis evita que um degrau (ex.: um golpe a mais por luta) vire a ordem.
const RANK_LEVELS = Object.freeze([40,60,80]);
function rankStats(goal, scId){
  const rows = Object.keys(PET_BONUS).map(k=>{
    let main=0, tie=0;
    RANK_LEVELS.forEach(level=>{
      const pet={rarity:'Legendary', level, stars:5, keys:[k]};
      if(goal==='pvp'){ const r=petArena(pet, scId, 3000); main+=r.match+r.dealt; tie+=r.left; return; }
      // XP/h em faixas de 0,5%: abaixo disso é ruído, e desempata quem morre menos e gasta menos comida.
      const r=petPve(pet, scId, 4000); main+=r.xpH; tie-=r.deathsH*1000+r.foods;
    });
    return {k, main:main/RANK_LEVELS.length, tie};
  });
  const best=Math.max(...rows.map(r=>r.main)), step=best*0.005;
  const base=Math.min(...rows.map(r=>r.main));
  rows.forEach(r=>{ r.band=Math.round((r.main-base)/(step||1)); });
  return rows.sort((a,b)=>b.band-a.band || b.tie-a.tie);
}

// Margem de empate entre dois status: 0,5% do melhor, a mesma faixa de ruído do rankStats.
const tieMargin = ranking => Math.max(...ranking.map(r=>r.main))*0.005;

// O pet é boa base de fusão? Os status do principal ficam para sempre, então todos deveriam estar entre os melhores.
// Fraco é só o que rende menos que o último dos N melhores por mais que a margem: quem empata com ele também serve.
function fusionAdvice(pet, ranking){
  const order=ranking.map(r=>r.k), byValue=ranking.map(r=>r.main).sort((a,b)=>b-a);
  const cut=byValue[pet.keys.length-1]-tieMargin(ranking);
  const weak=pet.keys.filter(k=>ranking[order.indexOf(k)].main<cut);
  return {grade: weak.length===0?'ideal':(weak.length===1?'bom':'ruim'), weak, missing:order.filter(k=>!pet.keys.includes(k))};
}

// Chance de a fusão passar o status desejado: sorteio entre os status do parceiro que o principal não tem;
// se ele não tiver nenhum novo, entre todos os que faltam (PetService::rollInheritedBonusKey).
function inheritChance(mainKeys, partnerKeys, wanted){
  let c=partnerKeys.filter(k=>!mainKeys.includes(k));
  if(!c.length) c=Object.keys(PET_BONUS).filter(k=>!mainKeys.includes(k));
  return c.includes(wanted) ? 1/c.length : 0;
}

export { petPve, petArena, pvpWinner, pveWinner, NEXT_RARITY, itemsToMaxStars, rankStats, tieMargin, fusionAdvice, inheritChance };
export { fighterFromState, maxOpponent, arenaRound }; // para as dicas de pontos
export { arenaFighter }; // só para o teste

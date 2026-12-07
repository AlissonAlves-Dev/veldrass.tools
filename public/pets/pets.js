// Interface da comparação de pets (depende de data.js, calc-core.js, boss.js e pets-core.js).
// O personagem vem do que foi salvo na calculadora; aqui só ficam os dois pets.
const CALC_STORE='veldrass-calc-v1', PET_STORE='veldrass-pets-v1';
const RARITIES=Object.keys(PETS).filter(k=>k!=='none');
const readStore=k=>{ try{ return JSON.parse(localStorage.getItem(k)); }catch(e){ return null; } };
const num=(v,max)=>{ const n=Number(v); return isFinite(n)&&n>=0&&n<=max?n:null; };

function loadCharacter(o){
  if(!o||typeof o!=='object') return false;
  if(CLASSES[o.cls]) S.cls=o.cls;
  if(DATA.hunts[o.hunt]) S.hunt=o.hunt;
  ['level','weapon','magic','magicBonus','dmgPct','critChance','critMult','atkSpeed','itemsDef','shield','shieldBonus','defPct','huntEff','potionEff','amuletEff','xpGlobal','lootRate','boostXp','boostLoot','petLevel','petStars']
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

function cleanPet(o, fallback){
  const p={...fallback, ...(o&&typeof o==='object'?o:{})};
  const rarity=RARITIES.includes(p.rarity)?p.rarity:'';
  return {rarity, level:Math.floor(num(p.level,1000)??1), stars:Math.min(5,Math.floor(num(p.stars,5)??0)),
    keys:rarity&&Array.isArray(p.keys)?[...new Set(p.keys.filter(k=>PET_BONUS[k]))].slice(0,PETS[rarity].bonusCount):[]};
}

const hasCharacter=loadCharacter(readStore(CALC_STORE));
const savedPets=readStore(PET_STORE)||[];
const equipped={rarity:S.petRarity, level:S.petLevel, stars:S.petStars, keys:S.petKeys};
const pets=[cleanPet(savedPets[0], hasCharacter?equipped:{}), cleanPet(savedPets[1], {rarity:'',level:1,stars:0,keys:[]})];

const row=(parent,label,control)=>{ const r=document.createElement('div'); r.className='row'; r.style.gridTemplateColumns='1fr 1fr';
  const l=document.createElement('label'); l.textContent=label; l.htmlFor=control.id; r.append(l,control); parent.appendChild(r); };
function select(id, options, value, onChange){
  const s=document.createElement('select'); s.id=id; options.forEach(([v,t])=>s.add(new Option(t,v))); s.value=value;
  s.onchange=()=>onChange(s.value); return s;
}

function buildPet(i){
  const pet=pets[i], el=document.getElementById('pet'+(i+1)); el.innerHTML='<h2>Pet '+(i+1)+'</h2>';
  row(el,'Raridade',select('rarity'+i,[['','Escolha…'],...RARITIES.map(k=>[k,PETS[k].nome])],pet.rarity,v=>{
    pets[i]=cleanPet({...pet,rarity:v}); buildPet(i); schedule(); document.getElementById('rarity'+i).focus(); }));
  if(!pet.rarity){ el.insertAdjacentHTML('beforeend','<p class="hint">Escolha a raridade para ver os status.</p>'); return; }
  const level=document.createElement('input'); level.type='number'; level.id='level'+i; level.min=1; level.value=pet.level;
  level.oninput=()=>{ pet.level=Math.floor(num(level.value,1000)??0); paint(); schedule(); };
  row(el,'Nível',level);
  row(el,'Estrelas',select('stars'+i,[0,1,2,3,4,5].map(n=>[String(n),n?'★'.repeat(n)+' ('+n+')':'Nenhuma']),String(pet.stars),v=>{ pet.stars=Number(v); paint(); schedule(); }));
  const info=document.createElement('p'); info.className='hint'; el.appendChild(info);
  const checks=Object.entries(PET_BONUS).map(([k,b])=>{
    const r=document.createElement('label'); r.className='row pet-check';
    const name=document.createElement('span'); name.textContent=b.nome;
    const val=document.createElement('span'); val.className='pet-val';
    const c=document.createElement('input'); c.type='checkbox'; c.checked=pet.keys.includes(k);
    c.onchange=()=>{ pet.keys=c.checked?[...pet.keys,k]:pet.keys.filter(x=>x!==k); paint(); schedule(); };
    r.append(name,val,c); el.appendChild(r); return {k,b,val,c};
  });
  function paint(){
    const p=PETS[pet.rarity], eff=pet.level+pet.stars*10, vals=petBonusValues(pet.rarity,eff,pet.keys), full=pet.keys.length>=p.bonusCount;
    info.textContent='Nível efetivo '+eff+' · vida '+fmt(p.baseHp+eff*p.hpPerLevel)+'. Marque os '+p.bonusCount+' status do pet ('+pet.keys.length+'/'+p.bonusCount+').';
    checks.forEach(x=>{ const on=pet.keys.includes(x.k); x.val.textContent=on?'+'+fmt(vals[x.k]||0,2)+x.b.unit:''; x.c.disabled=!on&&full; });
  }
  paint();
}

function buildSetup(){
  const el=document.getElementById('setup'), c=CLS();
  el.innerHTML='<h2>Seu personagem</h2><p class="hint"></p>';
  el.querySelector('p').textContent=(hasCharacter
    ?'Usando o que está salvo na calculadora: '+c.nome+' nível '+S.level+', cenário '+S.active+'.'
    :'Você ainda não preencheu a calculadora: a comparação usa um personagem de exemplo ('+c.nome+' nível '+S.level+').')+' ';
  el.querySelector('p').insertAdjacentHTML('beforeend','<a href="/calculadora/">Editar na calculadora</a>');
  row(el,'Caçada (PvE)',select('hunt',Object.keys(DATA.hunts).map(k=>[k,HUNTNAMES[k]||DATA.hunts[k].name]),S.hunt,v=>{ S.hunt=v; resetMarks(); S.boostMon=''; schedule(); }));
  row(el,'Comida',select('food',Object.entries(FOODS).map(([k,f])=>[k,f.name+' (cura '+f.heal+')']),S.huntFood,v=>{ S.huntFood=v; schedule(); }));
}

const verdict=(title,win,why)=>'<div class="verdict"><span>'+title+'</span><b>'+(win?'Pet '+win:'Empate')+'</b><small>'+why+'</small></div>';
const line=(label,a,b,d=0,suffix='')=>'<tr><td>'+label+'</td><td>'+fmt(a,d)+suffix+'</td><td>'+fmt(b,d)+suffix+'</td></tr>';
const head='<table><tr><th></th><th>Pet 1</th><th>Pet 2</th></tr>';

let goal='pve'; const wanted=['',''], rankCache=new Map();
function ranking(rarity, level){
  const key=JSON.stringify([rarity,level,goal,S.hunt,S.huntFood]);
  if(!rankCache.has(key)) rankCache.set(key, rankStats(rarity,level,5,goal,S.active));
  return rankCache.get(key);
}
const statName=k=>PET_BONUS[k].nome;
const list=keys=>keys.map(statName).join(', ');

function renderUpgrade(){
  const el=document.getElementById('upgrade');
  el.hidden=pets.some(p=>!p.rarity||p.keys.length<PETS[p.rarity].bonusCount);
  if(el.hidden) return;
  el.innerHTML='<h2>Upgrade e fusão</h2>';
  row(el,'Foco do pet',select('goal',[['pve','PvE (caçada)'],['pvp','PvP (arena)']],goal,v=>{ goal=v; wanted.fill(''); renderUpgrade(); document.getElementById('goal').focus(); }));
  const grid=document.createElement('div'); grid.className='verdicts'; el.appendChild(grid);
  pets.forEach((pet,i)=>{
    const other=pets[1-i], next=NEXT_RARITY[pet.rarity], rank=ranking(next||pet.rarity, pet.level), adv=fusionAdvice(pet,rank);
    const box=document.createElement('div'); box.className='advice'; grid.appendChild(box);
    const grade={ideal:['good','Ideal para investir'],bom:['','Bom, mas tem 1 status fraco'],ruim:['warn','Não vale investir']}[adv.grade];
    let h='<h3>Pet '+(i+1)+' · '+PETS[pet.rarity].nome+'</h3><p class="grade '+grade[0]+'">'+grade[1]+'</p>';
    if(adv.weak.length) h+='<p>Status fracos para este foco: '+list(adv.weak)+'.</p>';
    h+=pet.stars<5?'<p>Estrelas: faltam '+(5-pet.stars)+' para 5★, em média '+fmt(itemsToMaxStars(pet.stars),1)+' itens de domar a espécie.</p>':'<p>Já está com 5★.</p>';
    box.innerHTML=h;
    if(!next){ box.insertAdjacentHTML('beforeend','<p>Lendário é a raridade máxima: não há fusão.</p>'); return; }
    if(!adv.missing.includes(wanted[i])) wanted[i]=adv.missing[0];
    row(box,'Status para migrar',select('wanted'+i,adv.missing.map((k,n)=>[k,statName(k)+(n?'':' (recomendado)')]),wanted[i],v=>{ wanted[i]=v; renderUpgrade(); document.getElementById('wanted'+i).focus(); }));
    const keep=rank.map(r=>r.k).filter(k=>pet.keys.includes(k)).slice(0,pet.keys.length-1);
    h='<p>Para garantir, o segundo pet deve ser da mesma espécie, '+PETS[pet.rarity].nome+', 5★, com <b>'+statName(wanted[i])+'</b> e os outros status iguais aos deste (por exemplo: '+list(keep)+'). Assim a chance é de 100%.</p>';
    const chance=inheritChance(pet.keys,other.keys,wanted[i]);
    h+='<p>'+(other.rarity!==pet.rarity?'O Pet '+(2-i)+' não serve de segundo pet: a raridade é diferente.'
      :'Usando o Pet '+(2-i)+' (se for da mesma espécie e com 5★): '+fmt(chance*100)+'% de chance de receber '+statName(wanted[i])+'.')+'</p>';
    h+='<p class="hint">Vira '+PETS[next].nome+' e fica com a média dos dois níveis. Consome o segundo pet e 1 fragmento de fusão.</p>';
    box.insertAdjacentHTML('beforeend',h);
  });
  el.insertAdjacentHTML('beforeend','<p class="hint">Ordem dos status para este foco, do melhor ao pior (na raridade do Pet 1 após a fusão): '
    +list(ranking(NEXT_RARITY[pets[0].rarity]||pets[0].rarity, pets[0].level).map(r=>r.k))+'. Cada status é medido sozinho, no seu personagem.</p>');
}

function render(){
  document.getElementById('upgrade').hidden=true;
  const el=document.getElementById('result');
  try{ localStorage.setItem(PET_STORE,JSON.stringify(pets)); }catch(e){}
  const missing=pets.map((p,i)=>!p.rarity?'escolha a raridade do Pet '+(i+1)
    :p.keys.length<PETS[p.rarity].bonusCount?'marque os '+PETS[p.rarity].bonusCount+' status do Pet '+(i+1):'').filter(Boolean);
  if(missing.length){ el.innerHTML='<h2>Resultado</h2><p class="hint">Para comparar, '+missing.join(' e ')+'.</p>'; return; }
  const [a,b]=pets.map(p=>petPve(p,S.active)), arena=petArena(pets[0],pets[1],S.active);
  const pve=pveWinner(a,b), pvp=pvpWinner(arena), m=arena.match*100;
  let h='<h2>Resultado</h2><div class="verdicts">'
    +verdict('Melhor no PvE (caçada)',pve.win,pve.why)
    +verdict('Melhor no PvP (arena)',pvp,'no duelo direto, o Pet 1 vence '+fmt(m)+'% e o Pet 2 vence '+fmt(100-m)+'%')+'</div>';
  h+='<h3>PvE: caçada</h3>'+head+line('XP por hora',a.xpH,b.xpH)+line('Abates por hora',a.killsH,b.killsH)+line('Ouro total por hora',a.goldH,b.goldH)
    +line('Dano por golpe',a.damage,b.damage)+line('Defesa efetiva',a.defense,b.defense)+line('Mortes do personagem por hora',a.deathsH,b.deathsH,1)
    +line('Comidas em '+RULES.maxHuntHours+' h (você + pet)',Math.ceil(a.foods),Math.ceil(b.foods))
    +line('Vida do pet',a.petHp,b.petHp)+line('Defesa do próprio pet',a.petDef,b.petDef)+'</table>';
  [a,b].forEach((r,i)=>{ if(r.petLifeH<RULES.maxHuntHours) h+='<div class="warn">O Pet '+(i+1)+' morre em ~'+fmt(r.petLifeH*60)+' min desta caçada. Morto, ele perde os bônus, e o XP/h acima considera o pet vivo.</div>'; });
  const f=arena.a, g=arena.b;
  h+='<h3>PvP: Grand Arena</h3>'+head+line('Chance de vencer o duelo (melhor de 3)',m,100-m,0,'%')+line('Chance de vencer um round',arena.round*100,100-arena.round*100,0,'%')
    +line('Ataque',f.attack,g.attack)+line('Defesa',f.defense,g.defense)+line('Chance de crítico',f.critChance*100,g.critChance*100,1,'%')
    +line('Dano crítico',f.critMult*100,g.critMult*100,0,'%')+line('Tempo por golpe (s)',f.actionMs/1000,g.actionMs/1000,2)+line('Poder de combate',f.power,g.power)+'</table>';
  h+='<p class="hint">PvP: o seu personagem com o Pet 1 luta contra ele mesmo com o Pet 2. Contra adversários de outra classe ou defesa o resultado pode mudar. A arena não usa a vida nem a defesa do próprio pet; pontos de arena e agilidade ficam de fora por serem iguais nos dois lados. PvE: não inclui masmorra, world boss nem a caçada solo do pet.</p>';
  el.innerHTML=h;
  setTimeout(renderUpgrade,30); // o ranking dos status é mais lento: mostra o vencedor antes
}
let timer=null; function schedule(){ clearTimeout(timer); timer=setTimeout(render,120); }

buildSetup(); buildPet(0); buildPet(1); render();
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

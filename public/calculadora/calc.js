// Interface da calculadora (depende de data.js e calc-core.js).
// ---------- UI ----------
// Alterna o fundo das linhas visíveis de um bloco (ignora as de detalhe fechadas).
function stripe(sec){ if(!sec) return; let n=0; sec.querySelectorAll('.row').forEach(r=>{ const hidden=r.closest('[hidden]'); r.classList.toggle('alt',!hidden&&(n%2===1)); if(!hidden) n++; }); }
// Bloco recolhido para os campos opcionais (valores padrão já funcionam).
function advBox(parent,title){
  const d=document.createElement('details'); d.className='adv';
  d.innerHTML='<summary>'+title+'</summary><div class="adv-body"></div>';
  parent.appendChild(d); return d.querySelector('.adv-body');
}
// Pet: raridade, nível, estrelas e quais bônus ele tem. Ataque, defesa, crítico, velocidade e skills são calculados (applyPet).
function renderPetBonuses(){
  const box=document.getElementById('petbonus'); if(!box) return;
  const p=PETS[S.petRarity]||PETS.none, eff=petEffLevel(), vals=petBonusValues(S.petRarity,eff,S.petKeys), full=S.petKeys.length>=p.bonusCount;
  box.innerHTML='';
  const info=document.createElement('p'); info.className='hint';
  info.textContent=p.bonusCount?('Nível efetivo '+eff+'. Marque os '+p.bonusCount+' bônus que o seu pet '+p.nome.toLowerCase()+' tem ('+S.petKeys.length+'/'+p.bonusCount+').'):'Sem pet: não há bônus.';
  box.appendChild(info);
  Object.entries(PET_BONUS).forEach(([k,b])=>{
    const on=S.petKeys.includes(k);
    const row=document.createElement('label'); row.className='row pet-check';
    const val=on?'+'+fmt(vals[k]||0,2)+b.unit:'';
    row.innerHTML='<span>'+b.nome+'</span><span class="pet-val">'+val+'</span>';
    const c=document.createElement('input'); c.type='checkbox'; c.checked=on; c.disabled=!p.bonusCount||(!on&&full);
    c.onchange=()=>{ S.petKeys=c.checked?[...S.petKeys,k]:S.petKeys.filter(x=>x!==k); applyPet(); renderPetBonuses(); schedule(); };
    row.appendChild(c); box.appendChild(row);
  });
}
function petChanged(){ S.petStars=Number(S.petStars)||0; applyPet(); renderPetBonuses(); }
function numRow(parent,label,key,step=1,min=0,suffix='',onChange=null){
  const row=document.createElement('div'); row.className='row';
  row.innerHTML=`<label>${label}</label>`;
  const i=document.createElement('input'); i.type='number'; i.step=step; i.min=min; i.value=S[key]; i.dataset.key=key;
  i.oninput=()=>{ S[key]=parseFloat(i.value)||0; if(onChange) onChange(); schedule(); };
  row.appendChild(i); parent.appendChild(row);
}
// Campos que são a soma de vários equipamentos: clicar no nome abre um valor por equipamento e o total é somado.
// Slots que carregam cada stat (config/game.php): defesa em elmo/armadura/calça/luvas/botas/escudo; bônus de skill de arma
// em elmo/armadura/calça/luvas/botas; chance de crítico na arma e em uma armadura.
const SLOTS_ARMOR=[['helmet','Elmo'],['armor','Armadura'],['legs','Calça'],['gloves','Luvas'],['boots','Botas']];
const PARTS={itemsDef:[...SLOTS_ARMOR,['shield','Escudo']], magicBonus:SLOTS_ARMOR, critChance:[['weapon','Arma'],['armor','Armadura']]};
// Valor que o personagem já tem sem nenhum item (config/game.php: battle.critical_chance_base = 2%).
const PARTS_BASE={critChance:2};
const partsSum=key=>PARTS[key].reduce((a,[slot])=>a+(Number((S.parts[key]||{})[slot])||0),PARTS_BASE[key]||0);
function numRowParts(parent,label,key,step=1,min=0){
  const row=document.createElement('div'); row.className='row';
  const lab=document.createElement('label'); lab.className='partlabel'; lab.title='Clique para digitar o valor de cada equipamento';
  const i=document.createElement('input'); i.type='number'; i.step=step; i.min=min; i.value=S[key];
  const box=document.createElement('div'); box.className='parts';
  const paint=()=>{ const on=!!S.partsOn[key]; lab.textContent=(on?'▾ ':'▸ ')+label; box.hidden=!on; i.readOnly=on; i.title=on?'Soma dos equipamentos abaixo':''; };
  i.oninput=()=>{ S[key]=parseFloat(i.value)||0; schedule(); };
  lab.onclick=()=>{ S.partsOn[key]=!S.partsOn[key]; if(S.partsOn[key]){ S[key]=partsSum(key); i.value=S[key]; } paint(); stripe(parent); schedule(); };
  if(PARTS_BASE[key]){ const r=document.createElement('div'); r.className='row'; r.innerHTML='<label>Base do personagem (fixa)</label>';
    const p=document.createElement('input'); p.type='number'; p.value=PARTS_BASE[key]; p.readOnly=true; r.appendChild(p); box.appendChild(r); }
  PARTS[key].forEach(([slot,name])=>{
    const r=document.createElement('div'); r.className='row'; r.innerHTML='<label>'+name+'</label>';
    const p=document.createElement('input'); p.type='number'; p.step=step; p.min=min; p.value=(S.parts[key]||{})[slot]||0;
    p.oninput=()=>{ (S.parts[key]=S.parts[key]||{})[slot]=parseFloat(p.value)||0; S[key]=partsSum(key); i.value=S[key]; schedule(); };
    r.appendChild(p); box.appendChild(r); });
  row.appendChild(lab); row.appendChild(i); parent.appendChild(row); parent.appendChild(box); paint();
}
function buildChar(){
  const el=document.getElementById('char'); el.innerHTML='<h2>1. Seu personagem</h2>';
  const r=document.createElement('div'); r.className='row'; r.style.gridTemplateColumns='1fr 1fr'; r.innerHTML='<label>Classe</label>';
  const sel=document.createElement('select');
  sel.innerHTML=Object.entries(CLASSES).map(([k,v])=>'<option value="'+k+'">'+v.nome+'</option>').join(''); sel.value=S.cls;
  sel.onchange=()=>{ S.cls=sel.value; buildChar(); buildScenarios(); render(); };
  r.appendChild(sel); el.appendChild(r);
    const h=document.createElement('p'); h.className='hint'; h.style.margin='12px 0 14px'; h.textContent='Preencha os valores do personagem sem o pet: o pet é marcado em "Seu pet" e a calculadora soma sozinha. O painel de Status do jogo já inclui o pet. Nos campos com ▸, clique no nome para somar equipamento por equipamento.'; el.appendChild(h);
  const c=CLS();
  const rowsIn=box=>a=>(PARTS[a[1]]?numRowParts:numRow)(box,a[0],a[1],a[2]||1,a[3]!==undefined?a[3]:0);
  [['Nível do personagem','level',1,1],['Ataque da arma (já com aprimoramento)','weapon'],['Nível de '+c.skill,'magic'],
   ['Defesa dos itens (com o T, sem pontos e pet)','itemsDef'],['Nível de Escudo','shield']
  ].forEach(rowsIn(el));
  [['Bônus de skill de '+c.skill+' (itens)','magicBonus'],['Dano % extra (encantos)','dmgPct'],['Chance de crítico % (sem o pet)','critChance',0.1],
   ['Dano crítico % (sem o pet)','critMult'],['Velocidade de ataque % (sem o pet)','atkSpeed',0.5]
  ].forEach(rowsIn(advBox(el,'Avançado: bônus e crítico do personagem')));
  const petBox=advBox(el,'Seu pet (raridade, nível e status)');
  selRow(petBox,'Raridade do pet','petRarity',Object.entries(PETS).map(([k,p])=>[k,p.nome]),petChanged);
  numRow(petBox,'Nível do pet','petLevel',1,0,'',petChanged);
  selRow(petBox,'Estrelas do pet','petStars',[0,1,2,3,4,5].map(n=>[String(n),n?'★'.repeat(n)+' ('+n+')':'Nenhuma']),petChanged);
  const pb=document.createElement('div'); pb.id='petbonus'; petBox.appendChild(pb); renderPetBonuses();
  const check=document.createElement('div'); check.id='panelcheck'; el.appendChild(check);
  const card=document.createElement('div'); card.id='classcard'; advBox(el,'O que a sua classe faz (regras do jogo)').appendChild(card);
  stripe(el);
}
const SHOW_ELITE=false; // classe elite ainda não existe no jogo; mude para true quando for lançada
// O que o painel de Status do jogo deve mostrar (cenário ativo, com o pet): serve para o usuário conferir o que preencheu.
function renderPanelCheck(d){
  const el=document.getElementById('panelcheck'); if(!el) return;
  const pc=x=>fmt(x,Number.isInteger(Math.round(x*10)/10)?0:1)+'%';
  const rows=[['Vida',fmt(d.maxHp)],['Ataque',fmt(d.D)],['Defesa',fmt(d.effDef)],['Velocidade de ataque',pc(S.atkSpeed+S.petSpeed)],
    ['Dano crítico',pc(S.critMult+S.petCritDmg)],['Chance crítica',pc(S.critChance+S.petCrit)],['Passiva',pc(d.passivePct)]];
  el.innerHTML='<div class="ccard"><div class="chead"><b>Seu painel deve mostrar</b></div><table class="fixed">'
    +rows.map(([n,v])=>'<tr><td>'+n+'</td><td>'+v+'</td></tr>').join('')
    +'</table><div class="sub">Compare com Estatísticas → Poder, no jogo, usando os pontos do cenário atual. Se algum número não bater, revise o campo.</div></div>';
}
function renderClassCard(a,b){
  const el=document.getElementById('classcard'); if(!el) return; const c=CLS();
  const pct=x=>fmt(x,1)+'%', L='<span class="lock" title="Valor fixo do jogo (não editável)">🔒</span>';
  const mit=x=>c.passiva.tipo==='splash'?'—':pct(x*100);
  const extra = c.passiva.tipo==='splash' ? 'splash em todos os alvos' : (c.passiva.tipo==='block'?'dano reduzido pela metade':'golpe evitado');
  el.innerHTML='<div class="ccard"><div class="chead"><b>'+c.nome+'</b>'+(SHOW_ELITE?'<span class="tag">'+L+'elite: '+c.elite+'</span>':'')+'<span class="tag">'+L+'arma: '+c.arma+'</span></div>'
   +'<table class="fixed"><tr><th>Modificador</th><th>Valor</th></tr>'
   +'<tr><td>'+L+'Eficiência de ataque</td><td>× '+fmt(c.eff,2)+'</td></tr>'
   +'<tr><td>'+L+'Dano recebido</td><td>× '+fmt(c.taken,2)+'</td></tr>'
   +'<tr><td>'+L+'HP base</td><td>'+c.hpBase+' + '+c.hpLvl+' por nível → '+fmt(a.hpBase)+' no nível '+S.level+'</td></tr>'
   +'<tr><td>'+L+'Skill de arma</td><td>'+c.skill+' (XP de skill × '+fmt(c.skillMod,2)+')</td></tr>'
   +'<tr><td>'+L+'Pontos de atributo</td><td>'+earned()+' ('+RULES.pointsPerStep+' a cada '+RULES.levelsPerStep+' níveis)</td></tr>'
   +'<tr><td>'+L+'Passiva: '+c.passiva.nome+' (base)</td><td>'+pct(c.passiva.chance)+'</td></tr>'
   +'</table><div class="sub">'+c.passiva.desc+'</div></div>';
  const pr=document.getElementById('ptsresult');
  if(pr) pr.innerHTML='<h3>Com os seus pontos</h3><table class="fixed"><tr><th></th><th>'+scLabel('A')+'</th><th>'+scLabel('B')+'</th></tr>'
   +'<tr><td>Passiva efetiva</td><td>'+pct(a.passivePct)+'</td><td>'+pct(b.passivePct)+'</td></tr>'
   +(c.passiva.tipo==='splash'?'':'<tr><td>Mitigação de dano ('+extra+')</td><td>'+mit(a.mitig)+'</td><td>'+mit(b.mitig)+'</td></tr>')
   +'<tr><td>Dano por golpe</td><td>'+fmt(a.D)+'</td><td>'+fmt(b.D)+'</td></tr>'
   +'<tr><td>HP máximo</td><td>'+fmt(a.maxHp)+'</td><td>'+fmt(b.maxHp)+'</td></tr>'
   +'<tr><td>Defesa efetiva</td><td>'+fmt(a.effDef)+'</td><td>'+fmt(b.effDef)+'</td></tr></table>';
}
function buildHunt(){
  const el=document.getElementById('huntbox'); el.innerHTML='<h2>2. Onde você caça</h2>';
  const r=document.createElement('div'); r.className='row'; r.innerHTML='<label>Caçada</label>';
  const sel=document.createElement('select'); sel.style.width='100%';
  Object.keys(DATA.hunts).forEach(k=>{const o=document.createElement('option');o.value=k;o.textContent=HUNTNAMES[k]||DATA.hunts[k].name;sel.appendChild(o)});
  sel.value=S.hunt; sel.onchange=()=>{S.hunt=sel.value; resetMarks(); S.boostMon=''; fixTarget(); buildHunt(); buildScenarios(); schedule();};
  r.style.gridTemplateColumns='1fr 1fr'; r.appendChild(sel); el.appendChild(r);
  numRow(el,'Eficiência de Caça % (skill)','huntEff',0.1);
  // item alvo
  const drops=new Set(); monsKeys().forEach(m=>DATA.monsters[m].drops.forEach(d=>drops.add(d.key)));
  const t=document.createElement('div'); t.className='row'; t.style.gridTemplateColumns='1fr 1fr'; t.innerHTML='<label>Item alvo (ex.: chave)</label>';
  const ts=document.createElement('select'); ts.innerHTML=[...drops].map(k=>`<option value="${k}">${inm(k)}</option>`).join(''); ts.value=S.target; ts.onchange=()=>{S.target=ts.value;schedule()}; t.appendChild(ts); el.appendChild(t);
  selRow(el,'Comida que você usa','huntFood',Object.entries(FOODS).map(([k,f])=>[k,f.name+' (cura '+f.heal+')']),()=>{ S.heal=FOODS[S.huntFood].heal; });
  const adv=advBox(el,'Avançado: bônus, boost do dia e estoque');
  [['+ poção de batalha %','potionEff'],['+ amuleto/outros %','amuletEff'],
   ['Bônus global de XP % (poção etc.)','xpGlobal'],['Taxa de loot (1 = normal)','lootRate',0.1]].forEach(a=>numRow(adv,a[0],a[1],a[2]||1));
  // monstro do dia
  const b=document.createElement('div'); b.className='row'; b.style.gridTemplateColumns='1fr 1fr'; b.innerHTML='<label>Monstro do dia (boost)</label>';
  const bs=document.createElement('select'); bs.innerHTML='<option value="">— nenhum —</option>'+monsKeys().map(k=>`<option value="${k}">${nm(k)}</option>`).join('');
  bs.value=S.boostMon; bs.onchange=()=>{S.boostMon=bs.value;schedule()}; b.appendChild(bs); adv.appendChild(b);
  numRow(adv,'Boost: XP % (5–10)','boostXp'); numRow(adv,'Boost: loot % (10–20)','boostLoot');
  const f=document.createElement('div'); f.className='row'; f.style.gridTemplateColumns='1fr auto';
  f.innerHTML='<label>Contar fragmentos de fusão no ouro/h (loteria)</label>'; const c=document.createElement('input'); c.type='checkbox'; c.checked=S.fragments; c.style.width='auto'; c.onchange=()=>{S.fragments=c.checked;schedule()}; f.appendChild(c); adv.appendChild(f);
  numRow(adv,'Estoque de comida','stock');
  const h=document.createElement('p'); h.className='hint'; h.textContent='A eficiência de Caça encurta a espera entre um encontro e outro.'; el.appendChild(h); stripe(el);
}
function fixTarget(){ const drops=new Set(); monsKeys().forEach(m=>DATA.monsters[m].drops.forEach(d=>drops.add(d.key))); if(!drops.has(S.target)) S.target=[...drops].find(k=>/key/.test(k))||[...drops][0]; }
function scLabel(id){ return id+' ('+(S.active===id?'hoje':'teste')+')'; }
function buildScenario(id){
  const sc=S[id], el=document.getElementById('sc'+id); el.innerHTML=`<div class="sc-head"><h2>3. ${S.active===id?'Seus pontos hoje':'Pontos para testar'} (${id})</h2></div>`;
  if(S.active!==id){ const b=document.createElement('button'); b.type='button'; b.className='button button-muted sc-activate'; b.textContent='Uso este hoje';
    b.onclick=()=>{ S.active=id; buildScenarios(); render(); }; el.querySelector('.sc-head').appendChild(b); }
  const grid=document.createElement('div'); grid.id='pts'+id;
  [['Ataque','atk'],['Defesa','def'],['Vida','hp'],['Passiva ('+CLS().passiva.nome+')','pas']].forEach(([l,k])=>{
    const r=document.createElement('div'); r.className='row'; r.innerHTML=`<label>${l}</label>`;
    const i=document.createElement('input'); i.type='number'; i.min=0; i.value=sc[k]; i.oninput=()=>{sc[k]=Math.max(0,parseInt(i.value)||0); updatePts(id); schedule()}; r.appendChild(i); grid.appendChild(r);
  });
  el.appendChild(grid);
  const pts=document.createElement('div'); pts.className='pts'; pts.id='ptsinfo'+id; el.appendChild(pts);
  const w=document.createElement('div'); w.id='warn'+id; el.appendChild(w);

  updatePts(id); /* atributos: todas as linhas com a mesma cor (sem listras alternadas) */
}
function buildMarks(){
  const el=document.getElementById('marksbox'); if(!el) return; el.innerHTML='<details class="adv adv-section"><summary><h2>Marcas do Bestiário (opcional)</h2></summary><div class="adv-body"></div></details>'; const body=el.querySelector('.adv-body');
  const sc=S.A; // as marcas são as mesmas nos cenários A e B (S.A.marks === S.B.marks)
  const pts=document.createElement('div'); pts.className='pts'; pts.id='marksinfo'; body.appendChild(pts);
  const t=document.createElement('table'); t.className='mark';
  const HEAD={dmg:'Dano',xp:'XP',cc:'Crít.',cd:'D.crít.',ds:'Defesa',sp:'Vel. atq.'};
  t.innerHTML='<tr><th>Monstro</th>'+MARK_TYPES.map(ty=>`<th>${HEAD[ty]}<small class="th-sub">+${MARK[ty].slice(1).join(' / ').replaceAll('.',',')}%</small></th>`).join('')+'<th>Etapa</th></tr>';
  monsKeys().forEach(m=>{
    const tr=document.createElement('tr'); tr.innerHTML=`<td class="mark-name">${nm(m)}</td>`;
    MARK_TYPES.forEach(ty=>{
      const td=document.createElement('td'); td.dataset.label=HEAD[ty]+' (+'+MARK[ty].slice(1).join('/').replaceAll('.',',')+'%)'; const s=document.createElement('select');
      s.innerHTML=MARK[ty].map((v,i)=>`<option value="${i}">${i===0?'—':'nv'+i}</option>`).join(''); s.value=sc.marks[m][ty];
      s.onchange=()=>{sc.marks[m][ty]=+s.value; updateMarks(); schedule()}; td.appendChild(s); tr.appendChild(td);
    });
    const td=document.createElement('td'); td.dataset.label='Etapa'; const s=document.createElement('select');
    s.innerHTML=STAGEXP.map((v,i)=>`<option value="${i}">${i}${v?` (+${v}% XP)`:''}</option>`).join(''); s.value=sc.marks[m].stage; s.onchange=()=>{sc.marks[m].stage=+s.value;schedule()}; td.appendChild(s); tr.appendChild(td);
    t.appendChild(tr);
  });
  body.appendChild(t);
  const w=document.createElement('div'); w.id='markswarn'; body.appendChild(w);
  const hh=document.createElement('p'); hh.className='hint'; hh.textContent='Etapa do Bestiário: bônus de XP por espécie (2/3/4/5%) conforme os abates. Máx. 2 marcas por monstro; cada marca (tipo+nível) fica em um monstro só; tirar marca de Elite custa 30 mil de ouro. As marcas valem para os cenários A e B.'; body.appendChild(hh);
  updateMarks();
}
function updateMarks(){
  document.getElementById('marksinfo').innerHTML='<span>Marcas: <b>'+marksCost(S.A)+'</b> pts</span>';
  document.getElementById('markswarn').innerHTML=marksWarnings(S.A).map(x=>`<div class="warn">${x}</div>`).join('');
}
function updatePts(id){
  const sc=S[id], used=sc.atk+sc.def+sc.hp+sc.pas, left=earned()-used;
  document.getElementById('ptsinfo'+id).innerHTML=`<span>Pontos de atributo: <b class="${left<0?'warn':''}">${used}/${earned()}</b> (${left>=0?left+' livres':'excede '+(-left)})</span>`;
  const w=[]; if(left<0) w.push('Você distribuiu mais pontos de atributo do que tem.');
  document.getElementById('warn'+id).innerHTML=w.map(x=>`<div class="warn">${x}</div>`).join('');
}
function buildScenarios(){ buildScenario('A'); buildScenario('B'); buildMarks(); }

// ---------- resumo ----------
// Resposta em linguagem simples: o teste (outro) é melhor que o de hoje (atual)?
function renderSummary(act,oth,now,test,fNow,fTest){
  const el=document.getElementById('summary'); if(!el) return; const H=RULES.maxHuntHours;
  const diff=(test.xpH-now.xpH)/now.xpH*100, food=Math.ceil(fTest.total8)-Math.ceil(fNow.total8);
  const dies=fTest.deaths>0.1&&fTest.deaths>fNow.deaths+0.1;
  let cls='', title='Dá quase no mesmo', why='A diferença de XP por hora é menor que 0,5%.';
  if(dies){ cls='neg'; title='Fique com os pontos de hoje'; why='Com os pontos do teste ('+oth+') o seu personagem morre mais.'; }
  else if(diff>0.5){ cls='pos'; title='Vale a pena mudar para '+oth; why='Você ganha '+fmt(diff,1)+'% mais XP por hora'+(food>0?', gastando '+fmt(food)+' comidas a mais em '+H+' h.':'.'); }
  else if(diff<-0.5){ cls='neg'; title='Fique com os pontos de hoje'; why='O teste ('+oth+') rende '+fmt(-diff,1)+'% menos XP por hora.'; }
  else if(food) why+=' O teste gasta '+fmt(Math.abs(food))+' comidas a '+(food>0?'mais':'menos')+' em '+H+' h.';
  const line=(label,a,b,d=0)=>'<tr><td>'+label+'</td><td>'+fmt(a,d)+'</td><td>'+fmt(b,d)+'</td></tr>';
  let h='<h2>4. Resumo</h2><p class="big '+cls+'">'+title+'</p><p class="why">'+why+'</p><table><tr><th></th><th>Hoje ('+act+')</th><th>Teste ('+oth+')</th></tr>'
    +line('XP por hora',now.xpH,test.xpH)+line('Ouro por hora',now.totalGoldH,test.totalGoldH)
    +line('Horas para cair 1 '+inm(S.target),1/now.tgtH,1/test.tgtH,1)
    +line('Comidas para '+H+' h de caçada',Math.ceil(fNow.total8),Math.ceil(fTest.total8))+'</table>';
  [[act,fNow],[oth,fTest]].forEach(([id,f])=>{
    if(f.deaths>0) h+='<div class="warn">Com os pontos '+id+' o personagem morre. Use uma comida que cure mais, ou aumente defesa ou vida.</div>';
    else if(f.total8>S.stock) h+='<div class="warn">Com os pontos '+id+', as suas '+fmt(S.stock)+' comidas não duram as '+H+' h.</div>'; });
  el.innerHTML=h;
}

// ---------- resultado ----------
let timer=null; function schedule(){ clearTimeout(timer); timer=setTimeout(render,60); }
function delta(a,b,inv=false){ if(!isFinite(a)||a===0) return '<td class="d">—</td>'; const d=(b-a)/a*100; const good=inv?d<0:d>0; const cls=Math.abs(d)<0.05?'':(good?'pos':'neg'); return `<td class="d ${cls}">${d>0?'+':''}${fmt(d,1)}%</td>`; }
function render(){
  updatePts('A'); updatePts('B');
  const act=S.active, oth=act==='A'?'B':'A';
  renderClassCard(derive(S.A), derive(S.B));
  renderPanelCheck(derive(S[S.active]));
  const overhead=RULES.cycleOverheadSec;
  const A=metrics(S.A,overhead), B=metrics(S.B,overhead);
  // Comida: golpes sorteados na simulação (defesa, passiva, marcas) e regra de comer do jogo; o pet gasta comida até morrer.
  const M={A,B}, H=RULES.maxHuntHours;
  const cfOf=(id,fk)=>{ const m=M[id], cf=countFoods(m.r,FOODS[fk].heal,m.dv.maxHp), pet=petFoodsOver(cf,m.encH*m.r.actsPerEnc,H);
    return {player:cf.player*m.encH, deaths:cf.playerDeaths*m.encH, petOver:pet.foods, petLifeH:pet.lifeHours, petLifeFoods:cf.petLifeEats}; };
  const foodsOf=(id,fk)=>{ const c=cfOf(id,fk); return {player:c.player, pet:c.petOver, total8:c.player*H+c.petOver, deaths:c.deaths, petLifeH:c.petLifeH, petLifeFoods:c.petLifeFoods}; };
  const fA=foodsOf('A',S.huntFood), fB=foodsOf('B',S.huntFood), petOn=S.petRarity!=='none'&&petEffLevel()>0;
  const rows=[
   ['Ações por encontro',A.r.actsPerEnc,B.r.actsPerEnc,2,true],
   ['Ciclo por encontro (s)',A.cycle,B.cycle,1,true],
   ['Abates/h',A.killsH,B.killsH,0,false],
   ['XP/h',A.xpH,B.xpH,0,false],
   ['Ouro solto/h',A.goldH,B.goldH,0,false],
   ['Loot vendido ao NPC/h'+(S.fragments?' (com fragmentos)':''),A.lootH+(S.fragments?A.fragH:0),B.lootH+(S.fragments?B.fragH:0),0,false],
   ['Ouro total/h',A.totalGoldH,B.totalGoldH,0,false],
   [`Horas esperadas por ${inm(S.target)}`,1/A.tgtH,1/B.tgtH,1,true],
   [`Chance de ≥1 ${inm(S.target)} em ${S.horizon} h`,(1-Math.exp(-A.tgtH*S.horizon))*100,(1-Math.exp(-B.tgtH*S.horizon))*100,0,false,'%'],
   ['Comidas/h do jogador ('+FOODS[S.huntFood].name+')',fA.player,fB.player,1,true],
  ];
  let h='<table><tr><th></th><th>'+scLabel('A')+'</th><th>'+scLabel('B')+'</th><th>Teste vs hoje</th></tr>';
  rows.forEach(r=>{ h+=`<tr><td>${r[0]}</td><td>${fmt(r[1],r[3])}${r[5]||''}</td><td>${fmt(r[2],r[3])}${r[5]||''}</td>${act==='A'?delta(r[1],r[2],r[4]):delta(r[2],r[1],r[4])}</tr>`; });
  h+='</table>';
  // offline: aparece no Resumo
  const off=m=>({xp:m.xpH*H,gold:m.totalGoldH*H,kills:m.killsH*H});
  const oA=off(A), oB=off(B);
  const hoursOf=f=>f.total8>0?Math.min(H,S.stock/f.total8*H):H;
  let offline=`<h3>Caçada offline de 8 h (máximo do jogo)</h3><table><tr><th></th><th>A</th><th>B</th></tr>
   <tr><td>XP</td><td>${fmt(oA.xp)}</td><td>${fmt(oB.xp)}</td></tr>
   <tr><td>Ouro (solto + loot NPC)</td><td>${fmt(oA.gold)}</td><td>${fmt(oB.gold)}</td></tr>
   <tr><td>Abates</td><td>${fmt(oA.kills)}</td><td>${fmt(oB.kills)}</td></tr>
   <tr><td>Comidas do jogador (${FOODS[S.huntFood].name})</td><td>${fmt(Math.ceil(fA.player*H))}</td><td>${fmt(Math.ceil(fB.player*H))}</td></tr>
   ${petOn?`<tr><td>Comidas do pet (até ele morrer)</td><td>${fmt(Math.ceil(fA.pet))}</td><td>${fmt(Math.ceil(fB.pet))}</td></tr>`:''}
   <tr><td>Comidas necessárias (estoque: ${fmt(S.stock)})</td><td class="${fA.total8>S.stock?'neg':''}">${fmt(Math.ceil(fA.total8))}</td><td class="${fB.total8>S.stock?'neg':''}">${fmt(Math.ceil(fB.total8))}</td></tr>
   <tr><td>Horas que o estoque dura (máx. ${H})</td><td>${fmt(hoursOf(fA),1)}</td><td>${fmt(hoursOf(fB),1)}</td></tr></table>`;
  const warnF=(id,f)=>f.deaths>0?`<div class="warn">Cenário ${id}: com ${FOODS[S.huntFood].name} o personagem chegaria a 0 HP cerca de ${fmt(f.deaths,1)} vez(es) por hora. Escolha uma comida de cura maior.</div>`:'';
  if(petOn){ const petTxt=(id,f)=>isFinite(f.petLifeH)?`no cenário ${id} ele morre em ${f.petLifeH*60<1?'menos de 1 min':'~'+fmt(f.petLifeH*60)+' min'}, depois de ~${fmt(f.petLifeFoods,1)} comidas`:`no cenário ${id} ele aguenta toda a caçada`;
    offline+=`<p class="hint">Pet ${PETS[S.petRarity].nome} nível efetivo ${fmt(A.r.petEffLv)} (vida ${fmt(A.r.petMaxHp)}, defesa ${fmt(A.r.petOwnDef)}): ${petTxt('A',fA)}; ${petTxt('B',fB)}. Pet morto não volta na mesma caçada.</p>`; }
  h+=warnF('A',fA)+warnF('B',fB);
  h+='<h3>Comidas gastas em 8 h, por tipo de comida</h3><table><tr><th>Comida</th><th>Cura</th><th>A</th><th>B</th></tr>';
  Object.entries(FOODS).forEach(([k,fd])=>{ const a=foodsOf('A',k).total8, c=foodsOf('B',k).total8;
    h+=`<tr${k===S.huntFood?' class="sel"':''}><td>${fd.name}</td><td>${fd.heal}</td><td>${fmt(Math.ceil(a))}</td><td>${fmt(Math.ceil(c))}</td></tr>`; });
  h+='</table>';
  // defesa
  h+='<h3>Defesa efetiva vs. ataque dos monstros (com a marca de defesa de cada um)</h3><table><tr><th>Monstro</th><th>Ataque</th><th>A: def '+fmt(A.dv.effDef)+'</th><th>B: def '+fmt(B.dv.effDef)+'</th></tr>';
  const reg=(def,atk)=>{ if(def>=2*atk) return `<span class="good">0–1 por golpe</span>`; if(def<atk) return `<span class="warn">pesado (~${fmt(Math.ceil((atk-def*0.975)*CLS().taken))}/golpe)</span>`; const leak=Math.ceil(0.05*atk)*(2*atk-def)/atk; return `vazamento ~${fmt(Math.ceil(leak*CLS().taken))}/golpe`; };
  monsKeys().forEach(m=>{ const a=DATA.monsters[m].attack, ds=MARK.ds[S.A.marks[m].ds]; h+=`<tr><td>${nm(m)}</td><td>${a}</td><td>${reg(A.dv.effDefFor(ds),a)}</td><td>${reg(B.dv.effDefFor(ds),a)}</td></tr>`; });
  h+='</table><p class="hint">Espera extra por ciclo (latência e preparo) = '+fmt(overhead,1)+' s, fixa (medida num painel real de Mago nível 111, com 191 abates/h). Comidas: cada ataque de monstro é sorteado com a defesa efetiva, a passiva e o "dano recebido" da classe; o jogador come 1 comida por ação, só quando falta HP igual à cura. Não entram regeneração, veneno nem comida de outros tipos.</p>';
  document.querySelector('#results').innerHTML=h;
  renderSummary(act,oth,M[act],M[oth],act==='A'?fA:fB,act==='A'?fB:fA);
  document.querySelector('#summary').insertAdjacentHTML('beforeend',offline);
  // golpes para matar
  let g='<table><tr><th>Monstro</th><th>HP</th><th>Peso</th><th>A: golpes</th><th>A: falta p/ −1 golpe</th><th>B: golpes</th><th>B: falta p/ −1 golpe</th></tr>';
  const tw=Object.values(DATA.hunts[S.hunt].weights).reduce((a,b)=>a+b,0);
  monsKeys().forEach(m=>{
    const hp=DATA.monsters[m].hp, w=DATA.hunts[S.hunt].weights[m]/tw*100;
    const cell=(sc,dv)=>{ const dm=MARK.dmg[sc.marks[m].dmg]; const d=Math.round(dv.D*(1+dm/100)); const n=Math.ceil(hp/d);
      let gap='—'; if(n>1){ const need=hp/(n-1); const base=(need/(1+dm/100))/(dv.skillMult*CLS().eff*(1+S.dmgPct/100))-(S.weapon+S.petAtk+sc.atk); gap=base<=0?'0':'+'+Math.ceil(base)+' pts de ataque'; if(n-1<1) gap='—'; }
      return [`<td>${n} <span class="tag">${fmt(d)}/golpe</span></td>`,`<td>${gap}</td>`]; };
    const a=cell(S.A,A.dv), b=cell(S.B,B.dv);
    g+=`<tr><td>${nm(m)}</td><td>${fmt(hp)}</td><td>${fmt(w,0)}%</td>${a[0]}${a[1]}${b[0]}${b[1]}</tr>`;
  });
  g+='</table><p class="hint">Golpes sem crítico. "Falta" = pontos de ataque a mais (com a marca de dano atual) para o monstro cair em um golpe a menos; as marcas de dano contam por espécie.</p>';
  document.querySelector('#hits').innerHTML=g; renderBoss(); saveState();
}
const STORE='veldrass-calc-v1';
const EDITABLE=['cls','level','weapon','magic','magicBonus','dmgPct','critChance','critMult','atkSpeed','itemsDef','shield','shieldBonus','defPct','hunt','huntEff','potionEff','amuletEff','xpGlobal','lootRate','fragments','boostMon','boostXp','boostLoot','target','horizon','stock','petLevel','petStars','bossN'];
const BOSS_STR={bossKey:BOSSES,huntFood:FOODS,petRarity:PETS,bossSc:{A:1,B:1},active:{A:1,B:1}};
function snapshot(){ const o={}; EDITABLE.forEach(k=>o[k]=S[k]); Object.keys(BOSS_STR).forEach(k=>o[k]=S[k]); o.petKeys=S.petKeys; o.marks=S.A.marks; o.parts=S.parts; o.partsOn=S.partsOn; ['A','B'].forEach(id=>{const s=S[id]; o[id]={atk:s.atk,def:s.def,hp:s.hp,pas:s.pas};}); return o; }
function applyState(o){
  if(!o||typeof o!=='object') return;
  if(typeof o.cls==='string'&&CLASSES[o.cls]) S.cls=o.cls;
  if(typeof o.hunt==='string'&&DATA.hunts[o.hunt]) S.hunt=o.hunt;
  EDITABLE.forEach(k=>{ if(k==='cls'||k==='hunt'||!(k in o)) return;
    if(k==='boostMon'){ S[k]=(o[k]===''||(typeof o[k]==='string'&&monsKeys().includes(o[k])))?o[k]:''; }
    else if(k==='target'){ S[k]=String(o[k]); }
    else if(k==='fragments'){ S[k]=!!o[k]; }
    else { const n=Number(o[k]); if(isFinite(n)&&n>=0&&n<=10000000) S[k]=n; } });
  Object.keys(PARTS).forEach(k=>{ const src=o.parts&&o.parts[k]; S.parts[k]={};
    PARTS[k].forEach(([slot])=>{ const n=Number(src&&src[slot]); if(isFinite(n)&&n>=0&&n<=100000) S.parts[k][slot]=n; });
    S.partsOn[k]=!!(o.partsOn&&o.partsOn[k]); if(S.partsOn[k]) S[k]=partsSum(k); });
  const shared=emptyMarks(); S.A.marks=shared; S.B.marks=shared;
  // links antigos guardavam marcas por cenário: usa as do cenário A.
  const ms=(o.marks&&typeof o.marks==='object')?o.marks:(o.A&&o.A.marks);
  if(ms&&typeof ms==='object') monsKeys().forEach(m=>{ const mk=ms[m]; if(!mk||typeof mk!=='object') return;
    MARK_TYPES.forEach(t=>{ const n=parseInt(mk[t]); if(n>=0&&n<=3) shared[m][t]=n; });
    const st=parseInt(mk.stage); if(st>=0&&st<=5) shared[m].stage=st; });
  ['A','B'].forEach(id=>{ const s=o[id]; if(!s||typeof s!=='object') return;
    ['atk','def','hp','pas'].forEach(k=>{ const n=parseInt(s[k]); if(isFinite(n)&&n>=0&&n<=10000) S[id][k]=n; }); });
  Object.keys(BOSS_STR).forEach(k=>{ if(typeof o[k]==='string'&&Object.prototype.hasOwnProperty.call(BOSS_STR[k],o[k])) S[k]=o[k]; });
  if(Array.isArray(o.petKeys)) S.petKeys=o.petKeys.filter(k=>typeof k==='string'&&PET_BONUS[k]);
  S.petStars=Math.max(0,Math.min(5,Math.floor(S.petStars)||0));
  applyPet();
  S.heal=FOODS[S.huntFood].heal;
  fixTarget();
}
const encodeState=()=>btoa(unescape(encodeURIComponent(JSON.stringify(snapshot()))));
const decodeState=x=>JSON.parse(decodeURIComponent(escape(atob(x))));
// Link curto (#z=): o mesmo estado, sem as marcas zeradas, compactado (deflate) em base64 de URL. Os links #s= antigos continuam abrindo.
const pipe=async(bytes,stream)=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
async function shareHash(){
  if(typeof CompressionStream==='undefined') return '#s='+encodeState();
  const o=snapshot();
  o.marks=Object.fromEntries(Object.entries(o.marks).filter(([,m])=>Object.values(m).some(v=>v)));
  const bytes=await pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw'));
  return '#z='+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
// Estado que veio no endereço, ou null.
async function readLink(){
  const h=location.hash;
  if(h.startsWith('#s=')) return decodeState(h.slice(3));
  if(!h.startsWith('#z=')) return null;
  const bin=atob(h.slice(3).replace(/-/g,'+').replace(/_/g,'/'));
  const bytes=await pipe(Uint8Array.from(bin,c=>c.charCodeAt(0)), new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(bytes));
}
// Aberto por um link de outra pessoa: nada é gravado por cima dos dados do usuário até ele pedir.
let viewingLink=false;
function saveState(){ if(viewingLink) return; try{ if(typeof localStorage!=='undefined') localStorage.setItem(STORE,JSON.stringify(snapshot())); }catch(e){} }
function initState(linked){
  try{
    if(linked){
      // Passa os dados do usuário e os do link pelo mesmo applyState antes de comparar,
      // para o link do próprio usuário não ser tratado como de outra pessoa.
      const mine=localStorage.getItem(STORE); let own=null;
      if(mine){ applyState(JSON.parse(mine)); own=JSON.stringify(snapshot()); }
      applyState(linked); viewingLink=own!==null&&own!==JSON.stringify(snapshot()); }
    else if(typeof localStorage!=='undefined'){ const t=localStorage.getItem(STORE); if(t) applyState(JSON.parse(t)); }
  }catch(e){}
}
function wireButtons(){
  const b1=document.getElementById('btnShare'), b2=document.getElementById('btnReset'); if(!b1||!b2||typeof location==='undefined') return;
  b1.onclick=async()=>{ const url=location.href.split('#')[0]+await shareHash();
    const done=()=>{ b1.textContent='Link copiado!'; setTimeout(()=>b1.textContent='Copiar link com meus valores',2000); };
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(()=>prompt('Copie o link:',url)); else prompt('Copie o link:',url); };
  b2.hidden=viewingLink; // vendo um link, "restaurar" apagaria os dados do próprio usuário
  b2.onclick=()=>{ if(!confirm('Apagar os seus valores atuais e voltar aos padrões? Os builds salvos continuam.')) return; try{ localStorage.removeItem(STORE); }catch(e){} openOwn(); };
}
function renderRules(){
  const el=document.getElementById('rulesbox'); if(!el) return;
  const mk=(t,v)=>'<tr><td>'+t+'</td><td>'+v+'</td></tr>';
  const cls=Object.values(CLASSES).map(c=>mk(c.nome+' — eficiência / dano recebido / HP / passiva','× '+fmt(c.eff,2)+' / × '+fmt(c.taken,2)+' / '+c.hpBase+' + '+c.hpLvl+' por nível / '+c.passiva.nome+' '+c.passiva.chance+'%')).join('');
  el.innerHTML='<details><summary>🔒 Regras fixas do jogo usadas nos cálculos (somente leitura)</summary><table class="rules">'
   +mk('Chance de acerto',fmt(RULES.hit*100)+'%')+mk('Duração base da ação',fmt(RULES.actionBaseMs/1000,1)+' s (mínimo '+fmt(RULES.actionMinMs/1000,1)+' s)')
   +mk('Espera base entre encontros',RULES.searchBaseSec+' s (redução máxima '+RULES.maxEfficiency+'%)')+mk('Monstros por encontro',RULES.encounterMin+' a '+RULES.encounterMax)
   +mk('Caçada máxima',RULES.maxHuntHours+' h')+mk('Bônus de dano por nível de skill de combate','+'+fmt(RULES.skillPerLevel*100,1)+'%')
   +mk('Ponto de atributo','ataque +1 · defesa +1 · vida +'+RULES.hpPerPoint+' HP · passiva +'+RULES.passivePerPoint+'%')+mk('Pontos de atributo ganhos',RULES.pointsPerStep+' a cada '+RULES.levelsPerStep+' níveis')
   +mk('Marcas do Bestiário — dano / XP / crítico / dano crítico','dano '+MARK.dmg.slice(1).join('/')+'% · XP '+MARK.xp.slice(1).join('/')+'% · crítico '+MARK.cc.slice(1).join('/')+'% · dano crít. '+MARK.cd.slice(1).join('/')+'%')
   +mk('Custo das marcas (nível 1/2/3)',COST.slice(1).join(' / ')+' pontos')+mk('Máximo de marcas por monstro',RULES.maxMarksPerMonster+' (remover de monstro Elite custa '+fmt(RULES.removeEliteGold)+' de ouro)')
   +mk('Bônus de XP por etapa do Bestiário (1 a 5)',STAGEXP.slice(1).join('% / ')+'%')+cls
   +'</table><p class="hint">Monstros e caçadas: lidos do config/game.php do repositório (valores de 2026-11-20). Se o jogo for rebalanceado, estes dados ficam desatualizados.</p></details>';
}

// ---------- meus dados: aviso de link recebido e builds salvos ----------
const SAVES='veldrass-calc-saves-v1', MAX_SAVES=20;
// Recarrega sem o link no endereço, ou seja, com os dados guardados no navegador.
function openOwn(){ history.replaceState(null,'',location.pathname); location.reload(); }
function readSaves(){ try{ const a=JSON.parse(localStorage.getItem(SAVES)); return Array.isArray(a)?a.filter(x=>x&&typeof x.name==='string'&&x.data&&typeof x.data==='object'):[]; }catch(e){ return []; } }
function writeSaves(a){ try{ localStorage.setItem(SAVES,JSON.stringify(a)); return true; }catch(e){ alert('O navegador não deixou salvar.'); return false; } }
// Salva com um nome; o mesmo nome é substituído.
function addSave(name, data){
  const a=readSaves().filter(x=>x.name!==name);
  if(a.length>=MAX_SAVES){ alert('Limite de '+MAX_SAVES+' builds salvos. Exclua um antes.'); return false; }
  return writeSaves([{name,data},...a]);
}
const button=(text,cls,onClick)=>{ const b=document.createElement('button'); b.type='button'; b.className='button '+cls; b.textContent=text; b.onclick=onClick; return b; };
function buildLinkBanner(){
  const el=document.getElementById('linkbanner'); if(!el||!viewingLink) return; el.hidden=false;
  el.innerHTML='<p><strong>Você está vendo os valores de um link.</strong> Os seus dados continuam guardados e o que você mudar aqui não é salvo.</p>';
  el.append(button('Voltar aos meus dados','button-primary',openOwn),
    button('Usar estes valores como meus','button-muted',()=>{
      // Guarda os dados atuais antes de substituir, para dar para voltar.
      let mine=null; try{ mine=JSON.parse(localStorage.getItem(STORE)); }catch(e){}
      if(mine&&!addSave('Antes do link ('+new Date().toLocaleString('pt-BR')+')',mine)) return;
      viewingLink=false; saveState(); openOwn(); }));
}
function buildSaves(){
  const el=document.getElementById('savesbox'); if(!el) return; const open=!!el.querySelector('details[open]'); el.innerHTML='';
  const box=advBox(el,'Meus builds salvos'), wrap=box.parentElement; wrap.classList.add('adv-section'); wrap.open=open;
  const form=document.createElement('form'); form.className='save-form';
  const name=document.createElement('input'); name.maxLength=60; name.placeholder='Nome do build (ex.: Mago da Fortaleza)'; name.setAttribute('aria-label','Nome do build');
  const ok=button('Salvar valores atuais','button-primary',null); ok.type='submit'; form.append(name,ok);
  form.onsubmit=ev=>{ ev.preventDefault(); const n=name.value.trim()||'Build de '+new Date().toLocaleString('pt-BR');
    if(readSaves().some(x=>x.name===n)&&!confirm('Já existe "'+n+'". Substituir?')) return;
    if(addSave(n,snapshot())) buildSaves(); };
  box.appendChild(form);
  readSaves().forEach(item=>{
    const r=document.createElement('div'); r.className='save-row';
    const label=document.createElement('span'); label.textContent=item.name;
    r.append(label,
      button('Carregar','button-muted',()=>{ if(!confirm('Carregar "'+item.name+'"? Os valores atuais da calculadora serão substituídos.')) return;
        try{ localStorage.setItem(STORE,JSON.stringify(item.data)); }catch(e){ return; } openOwn(); }),
      button('Excluir','button-muted',()=>{ if(confirm('Excluir "'+item.name+'"?')&&writeSaves(readSaves().filter(x=>x.name!==item.name))) buildSaves(); }));
    box.appendChild(r);
  });
  box.insertAdjacentHTML('beforeend','<p class="hint">Os builds ficam só neste navegador. Para levar a outro aparelho, use "Copiar link com meus valores".</p>');
}

// ---------- comida para world boss ----------
function selRow(parent,label,key,opts,onChange){
  const r=document.createElement('div'); r.className='row'; r.style.gridTemplateColumns='1fr 1fr'; r.innerHTML=`<label>${label}</label>`;
  const sel=document.createElement('select'); sel.innerHTML=opts.map(([v,t])=>`<option value="${v}">${t}</option>`).join(''); sel.value=S[key];
  sel.onchange=()=>{ S[key]=sel.value; if(onChange) onChange(); schedule(); }; r.appendChild(sel); parent.appendChild(r);
}
function buildBoss(){
  const el=document.getElementById('bossbox'); if(!el) return; el.innerHTML='';
  selRow(el,'Boss','bossKey',Object.entries(BOSSES).map(([k,b])=>[k,b.name+' (nível '+b.level+')']));
  const fh=document.createElement('p'); fh.className='hint'; fh.textContent='Comida: a mesma escolhida em "Onde você caça".'; el.appendChild(fh);
  selRow(el,'Cenário de defesa','bossSc',[['A','Cenário A'],['B','Cenário B']]);
  numRow(el,'Participantes no evento','bossN',1,1);
  const out=document.createElement('div'); out.id='bossout'; el.appendChild(out); stripe(el);
}
function renderBoss(){
  const out=document.getElementById('bossout'); if(!out) return;
  const b=BOSSES[S.bossKey], f=FOODS[S.huntFood], r=bossFoodNeeded(S.bossKey,S.bossSc,S.bossN,S.huntFood);
  let h=`<p class="big">${fmt(r.qty)} × ${f.name}</p><p class="hint">para aguentar os ${BOSS_BATTLE_SEC/60} min de luta contra ${b.name}, com a defesa do cenário ${S.bossSc} (${fmt(r.dv.effDef)}) e HP máximo ${fmt(r.maxHp)}.</p>`;
  h+=`<table><tr><th>Dano esperado em ${BOSS_BATTLE_SEC/60} min</th><th>Valor</th></tr>
   <tr><td>Golpes que acertam você (~)</td><td>${fmt(r.hitsOnMe,1)}</td></tr>
   <tr><td>Dano dos golpes</td><td>${fmt(r.hitDmg)}</td></tr>`
   +(b.effect?`<tr><td>Dano de ${b.effect.tipo.toLowerCase()} (${fmt(b.effect.chance*100)}% por golpe, ${b.effect.dmg} a cada ${b.effect.ms/1000} s)</td><td>${fmt(r.effDmg)}</td></tr>`:'')
   +`<tr><td>Dano total</td><td>${fmt(r.total)}</td></tr></table>`;
  if(r.maxHit>=r.maxHp) h+='<div class="warn">Um único golpe pode tirar todo o seu HP: comida não adianta, aumente defesa ou vida.</div>';
  h+='<h3>Mesma luta com cada comida</h3><table><tr><th>Comida</th><th>Cura</th><th>Quantidade</th></tr>';
  Object.entries(FOODS).forEach(([k,fd])=>{ h+=`<tr${k===S.huntFood?' class="sel"':''}><td>${fd.name}</td><td>${fd.heal}</td><td>${fmt(Math.ceil(r.total/fd.heal))}</td></tr>`; });
  h+=`</table><p class="hint">Estimativa. Golpes de alvo único acertam você em 1 de ${fmt(Math.max(1,Math.floor(S.bossN)||1))} (participantes); golpes em área acertam todos. Usa a defesa efetiva, a passiva e o "dano recebido" da classe. Não inclui comida do pet, resistência a veneno/fogo nem regeneração.</p>`;
  out.innerHTML=h;
}
(async()=>{
  let linked=null; try{ linked=await readLink(); }catch(e){} // link quebrado: abre os dados do próprio usuário
  initState(linked); buildChar(); buildBoss(); buildHunt(); buildScenarios(); renderRules(); wireButtons(); buildLinkBanner(); buildSaves(); render();
})();
// Colar um link na mesma aba só troca o #: recarrega para passar pelo mesmo cuidado.
window.addEventListener('hashchange',()=>location.reload());

// Cache offline compartilhado com o Boss Watch.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

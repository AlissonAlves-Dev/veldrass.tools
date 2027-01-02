// Interface da calculadora. Usa globais de data.js, calc-core.js e boss.js (ainda scripts comuns), foco.js e anuncio.js.
// Importa e é importado pelo importar.js: o ciclo funciona porque cada um só chama o outro depois de os dois terem carregado.

import { buildImport, apagarRascunho } from './importar.js';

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
  const volta=guardarFoco(box);
  box.innerHTML='';
  const info=document.createElement('p'); info.className='hint';
  info.textContent=p.bonusCount?('Nível efetivo '+eff+'. Marque os '+p.bonusCount+' bônus que o seu pet '+p.nome.toLowerCase()+' tem ('+S.petKeys.length+'/'+p.bonusCount+').'):'Sem pet: não há bônus.';
  box.appendChild(info);
  Object.entries(PET_BONUS).forEach(([k,b])=>{
    const on=S.petKeys.includes(k);
    const row=document.createElement('label'); row.className='row pet-check';
    const val=on?'+'+fmt(vals[k]||0,2)+b.unit:'';
    row.innerHTML='<span>'+b.nome+'</span><span class="pet-val">'+val+'</span>';
    const c=document.createElement('input'); c.id='pb-'+k; c.type='checkbox'; c.checked=on; c.disabled=!p.bonusCount||(!on&&full);
    c.onchange=()=>{ S.petKeys=c.checked?[...S.petKeys,k]:S.petKeys.filter(x=>x!==k); applyPet(); renderPetBonuses(); schedule(); };
    row.appendChild(c); box.appendChild(row);
  });
  volta();
}
function petChanged(){ S.petStars=Number(S.petStars)||0; applyPet(); renderPetBonuses(); }
function numRow(parent,label,key,step=1,min=0,suffix='',onChange=null){
  const row=document.createElement('div'); row.className='row';
  row.innerHTML=`<label for="c-${key}">${label}</label>`;
  const i=document.createElement('input'); i.id='c-'+key; i.type='number'; i.step=step; i.min=min; i.value=S[key]; i.dataset.key=key;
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
  // O nome abre os campos por equipamento: é um botão, para o teclado chegar nele. O campo do total leva o mesmo nome.
  const lab=document.createElement('button'); lab.type='button'; lab.className='partlabel'; lab.title='Clique para digitar o valor de cada equipamento';
  const i=document.createElement('input'); i.type='number'; i.step=step; i.min=min; i.value=S[key]; i.setAttribute('aria-label',label);
  const box=document.createElement('div'); box.className='parts'; box.id='parts-'+key; box.setAttribute('role','group'); box.setAttribute('aria-label',label);
  lab.setAttribute('aria-controls',box.id); lab.setAttribute('aria-label',label); // o ▸ fica na tela e fora do nome
  const paint=()=>{ const on=!!S.partsOn[key]; lab.textContent=(on?'▾ ':'▸ ')+label; lab.setAttribute('aria-expanded',on); box.hidden=!on; i.readOnly=on; i.title=on?'Soma dos equipamentos abaixo':''; };
  i.oninput=()=>{ S[key]=parseFloat(i.value)||0; schedule(); };
  lab.onclick=()=>{ S.partsOn[key]=!S.partsOn[key]; if(S.partsOn[key]){ S[key]=partsSum(key); i.value=S[key]; } paint(); stripe(parent); schedule(); };
  if(PARTS_BASE[key]){ const r=document.createElement('div'); r.className='row'; r.innerHTML='<label for="b-'+key+'">Base do personagem (fixa)</label>';
    const p=document.createElement('input'); p.id='b-'+key; p.type='number'; p.value=PARTS_BASE[key]; p.readOnly=true; r.appendChild(p); box.appendChild(r); }
  PARTS[key].forEach(([slot,name])=>{
    const r=document.createElement('div'); r.className='row'; r.innerHTML='<label for="p-'+key+'-'+slot+'">'+name+'</label>';
    const p=document.createElement('input'); p.id='p-'+key+'-'+slot; p.type='number'; p.step=step; p.min=min; p.value=(S.parts[key]||{})[slot]||0;
    p.oninput=()=>{ (S.parts[key]=S.parts[key]||{})[slot]=parseFloat(p.value)||0; S[key]=partsSum(key); i.value=S[key]; schedule(); };
    r.appendChild(p); box.appendChild(r); });
  row.appendChild(lab); row.appendChild(i); parent.appendChild(row); parent.appendChild(box); paint();
}
function buildChar(){
  const el=document.getElementById('char'); el.innerHTML='<h2>1. Seu personagem</h2>';
  const r=document.createElement('div'); r.className='row'; r.style.gridTemplateColumns='1fr 1fr'; r.innerHTML='<label for="c-cls">Classe</label>';
  const sel=document.createElement('select'); sel.id='c-cls';
  sel.innerHTML=Object.entries(CLASSES).map(([k,v])=>'<option value="'+k+'">'+v.nome+'</option>').join(''); sel.value=S.cls;
  sel.onchange=()=>{ const volta=guardarFoco(el); S.cls=sel.value; buildChar(); buildScenarios(); render(); volta(); };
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
const ICONE_CADEADO='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const SHOW_ELITE=false; // classe elite ainda não existe no jogo; mude para true quando for lançada
// O que o painel de Status do jogo deve mostrar (cenário ativo, com o pet): serve para o usuário conferir o que preencheu.
function renderPanelCheck(d){
  const el=document.getElementById('panelcheck'); if(!el) return;
  const pc=x=>fmt(x,Number.isInteger(Math.round(x*10)/10)?0:1)+'%';
  const rows=[['Vida',fmt(d.maxHp)],['Ataque',fmt(d.D)],['Defesa',fmt(d.effDef)],['Velocidade de ataque',pc(S.atkSpeed+S.petSpeed)],
    ['Dano crítico',pc(S.critMult+S.petCritDmg)],['Chance crítica',pc(S.critChance+S.petCrit)],['Passiva',pc(d.passivePct)]];
  el.innerHTML='<div class="ccard"><div class="chead"><b>Seu painel deve mostrar</b></div><table class="fixed">'
    +rows.map(([n,v])=>'<tr><td role="rowheader">'+n+'</td><td>'+v+'</td></tr>').join('')
    +'</table><div class="sub">Compare com Estatísticas → Poder, no jogo, usando os pontos do conjunto ativo. Se algum número não bater, revise o campo.</div></div>';
}
function renderClassCard(a){
  const el=document.getElementById('classcard'); if(!el) return; const c=CLS();
  const pct=x=>fmt(x,1)+'%', L='<span class="lock" title="Valor fixo do jogo (não editável)">'+ICONE_CADEADO+'</span>';
  el.innerHTML='<div class="ccard"><div class="chead"><b>'+c.nome+'</b>'+(SHOW_ELITE?'<span class="tag">'+L+'elite: '+c.elite+'</span>':'')+'<span class="tag">'+L+'arma: '+c.arma+'</span></div>'
   +'<table class="fixed"><tr><th>Modificador</th><th>Valor</th></tr>'
   +'<tr><td role="rowheader">'+L+'Eficiência de ataque</td><td>× '+fmt(c.eff,2)+'</td></tr>'
   +'<tr><td role="rowheader">'+L+'Dano recebido</td><td>× '+fmt(c.taken,2)+'</td></tr>'
   +'<tr><td role="rowheader">'+L+'HP base</td><td>'+c.hpBase+' + '+c.hpLvl+' por nível → '+fmt(a.hpBase)+' no nível '+S.level+'</td></tr>'
   +'<tr><td role="rowheader">'+L+'Skill de arma</td><td>'+c.skill+' (XP de skill × '+fmt(c.skillMod,2)+')</td></tr>'
   +'<tr><td role="rowheader">'+L+'Pontos de atributo</td><td>'+earned()+' ('+RULES.pointsPerStep+' a cada '+RULES.levelsPerStep+' níveis)</td></tr>'
   +'<tr><td role="rowheader">'+L+'Passiva: '+c.passiva.nome+' (base)</td><td>'+pct(c.passiva.chance)+'</td></tr>'
   +'</table><div class="sub">'+c.passiva.desc+'</div></div>';
}
function buildHunt(){
  const el=document.getElementById('huntbox'); el.innerHTML='<h2>2. Onde você caça</h2>';
  const r=document.createElement('div'); r.className='row'; r.innerHTML='<label for="c-hunt">Caçada</label>';
  const sel=document.createElement('select'); sel.id='c-hunt'; sel.style.width='100%';
  Object.keys(DATA.hunts).forEach(k=>{const o=document.createElement('option');o.value=k;o.textContent=HUNTNAMES[k]||DATA.hunts[k].name;sel.appendChild(o)});
  sel.value=S.hunt; sel.onchange=()=>{ const volta=guardarFoco(el); S.hunt=sel.value; resetMarks(); S.boostMon=''; fixTarget(); buildHunt(); buildScenarios(); schedule(); volta(); };
  r.style.gridTemplateColumns='1fr 1fr'; r.appendChild(sel); el.appendChild(r);
  numRow(el,'Eficiência de Caça % (skill)','huntEff',0.1);
  // item alvo
  const drops=new Set(); monsKeys().forEach(m=>DATA.monsters[m].drops.forEach(d=>drops.add(d.key)));
  const t=document.createElement('div'); t.className='row'; t.style.gridTemplateColumns='1fr 1fr'; t.innerHTML='<label for="c-target">Item alvo (ex.: chave)</label>';
  const ts=document.createElement('select'); ts.id='c-target'; ts.innerHTML=[...drops].map(k=>`<option value="${k}">${inm(k)}</option>`).join(''); ts.value=S.target; ts.onchange=()=>{S.target=ts.value;schedule()}; t.appendChild(ts); el.appendChild(t);
  selRow(el,'Comida que você usa','huntFood',Object.entries(FOODS).map(([k,f])=>[k,f.name+' (cura '+f.heal+')']),()=>{ S.heal=FOODS[S.huntFood].heal; });
  const adv=advBox(el,'Avançado: bônus, boost do dia e estoque');
  [['+ poção de batalha %','potionEff'],['+ amuleto/outros %','amuletEff'],
   ['Bônus global de XP % (poção etc.)','xpGlobal'],['Taxa de loot (1 = normal)','lootRate',0.1]].forEach(a=>numRow(adv,a[0],a[1],a[2]||1));
  // monstro do dia
  const b=document.createElement('div'); b.className='row'; b.style.gridTemplateColumns='1fr 1fr'; b.innerHTML='<label for="c-boost">Monstro do dia (boost)</label>';
  const bs=document.createElement('select'); bs.id='c-boost'; bs.innerHTML='<option value="">— nenhum —</option>'+monsKeys().map(k=>`<option value="${k}">${nm(k)}</option>`).join('');
  bs.value=S.boostMon; bs.onchange=()=>{S.boostMon=bs.value;schedule()}; b.appendChild(bs); adv.appendChild(b);
  numRow(adv,'Boost: XP % (5–10)','boostXp'); numRow(adv,'Boost: loot % (10–20)','boostLoot');
  const f=document.createElement('div'); f.className='row'; f.style.gridTemplateColumns='1fr auto';
  f.innerHTML='<label for="c-fragments">Contar fragmentos de fusão no ouro/h (loteria)</label>'; const c=document.createElement('input'); c.id='c-fragments'; c.type='checkbox'; c.checked=S.fragments; c.style.width='auto'; c.onchange=()=>{S.fragments=c.checked;schedule()}; f.appendChild(c); adv.appendChild(f);
  numRow(adv,'Estoque de comida','stock');
  const h=document.createElement('p'); h.className='hint'; h.textContent='A eficiência de Caça encurta a espera entre um encontro e outro.'; el.appendChild(h); stripe(el);
}
function fixTarget(){ const drops=new Set(); monsKeys().forEach(m=>DATA.monsters[m].drops.forEach(d=>drops.add(d.key))); if(!drops.has(S.target)) S.target=[...drops].find(k=>/key/.test(k))||[...drops][0]; }
// Nome que o usuário dá a cada conjunto de pontos (como no jogo). Vem também de link compartilhado: no HTML, só escapado.
const SC_NAME_MAX=24;
const scName=id=>String(S[id].name||'').trim()||'Build '+id;
const escHtml=t=>t.replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const scHtml=id=>escHtml(scName(id));
function buildScenario(id){
  const sc=S[id], el=document.getElementById('sc'+id); const on=S.active===id; el.classList.toggle('sc-on',on);
  el.innerHTML=`<div class="sc-head"><div class="sc-title"><h2><span>3.</span></h2><small class="sc-state" id="scstate-${id}">${on?'Ativo':'Inativo'}</small></div></div>`;
  const nameIn=document.createElement('input'); nameIn.type='text'; nameIn.className='sc-name'; nameIn.maxLength=SC_NAME_MAX; nameIn.value=sc.name||''; nameIn.placeholder='Build '+id;
  // Os dois cartões têm campos com os mesmos nomes: o grupo diz ao leitor de tela de qual conjunto é cada um.
  const grid=document.createElement('div'); grid.id='pts'+id; grid.setAttribute('role','group');
  const nomearGrupo=()=>grid.setAttribute('aria-label','Pontos de '+scName(id)); nomearGrupo();
  nameIn.setAttribute('aria-label','Nome do conjunto de pontos '+id); nameIn.oninput=()=>{ sc.name=nameIn.value; nomearGrupo(); schedule(); }; el.querySelector('h2').appendChild(nameIn); el.querySelector('h2').setAttribute('aria-describedby','scstate-'+id);
  if(S.active!==id){ const b=document.createElement('button'); b.type='button'; b.className='button button-muted sc-activate'; b.textContent='Ativar';
    b.onclick=()=>{ const volta=guardarFoco(el); S.active=id; buildScenarios(); render(); volta(()=>el.querySelector('h2')); }; el.querySelector('.sc-head').appendChild(b); }
  [['Ataque','atk'],['Defesa','def'],['Vida','hp'],['Passiva ('+CLS().passiva.nome+')','pas']].forEach(([l,k])=>{
    const r=document.createElement('div'); r.className='row'; r.innerHTML=`<label for="pt${id}-${k}">${l}</label>`;
    const i=document.createElement('input'); i.id='pt'+id+'-'+k; i.type='number'; i.min=0; i.value=sc[k]; i.oninput=()=>{sc[k]=Math.max(0,parseInt(i.value)||0); updatePts(id); schedule()}; r.appendChild(i); grid.appendChild(r);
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
    const tr=document.createElement('tr'); tr.innerHTML=`<td class="mark-name" role="rowheader">${nm(m)}</td>`;
    MARK_TYPES.forEach(ty=>{
      const td=document.createElement('td'); td.dataset.label=HEAD[ty]+' (+'+MARK[ty].slice(1).join('/').replaceAll('.',',')+'%)'; const s=document.createElement('select');
      s.innerHTML=MARK[ty].map((v,i)=>`<option value="${i}">${i===0?'—':'nv'+i}</option>`).join(''); s.value=sc.marks[m][ty]; s.setAttribute('aria-label',nm(m)+': '+labelOf(ty));
      s.onchange=()=>{sc.marks[m][ty]=+s.value; updateMarks(); schedule()}; td.appendChild(s); tr.appendChild(td);
    });
    const td=document.createElement('td'); td.dataset.label='Etapa'; const s=document.createElement('select');
    s.innerHTML=STAGEXP.map((v,i)=>`<option value="${i}">${i}${v?` (+${v}% XP)`:''}</option>`).join(''); s.value=sc.marks[m].stage; s.setAttribute('aria-label',nm(m)+': Etapa'); s.onchange=()=>{sc.marks[m].stage=+s.value;schedule()}; td.appendChild(s); tr.appendChild(td);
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
// Nota fixa abaixo das builds: o que cada ponto de atributo vale no jogo (valores de RULES e da classe escolhida).
function buildPtsNote(){
  const el=document.getElementById('ptsnota'); if(!el) return; const c=CLS(), pas=c.passiva;
  const efeito = pas.tipo==='splash' ? 'chance de o seu golpe se repetir em todos os outros alvos vivos'
    : pas.tipo==='block' ? 'chance de bloquear 50% do dano de um golpe (com escudo)' : 'chance de esquivar totalmente de um golpe (com arco)';
  const pct = String(RULES.passivePerPoint).replace('.',','), pctSkill = String(Math.round(RULES.skillPerLevel*1000)/10).replace('.',',');
  el.innerHTML='<h2>O que cada ponto de atributo faz</h2><ul class="pts-nota">'
    +'<li><b>Ataque:</b> +1 de dano base por ponto. Ele soma com o ataque da arma e do pet e depois é multiplicado pela sua habilidade de '+c.skill+' e pelos bônus de dano.</li>'
    +'<li><b>Defesa:</b> +1 de defesa por ponto, somada à defesa dos itens e do pet. Reduz o dano de cada golpe recebido.</li>'
    +'<li><b>Vida:</b> +'+RULES.hpPerPoint+' de HP máximo por ponto.</li>'
    +'<li><b>Passiva ('+pas.nome+'):</b> +'+pct+'% por ponto na '+efeito+'. Ela começa em '+pas.chance+'% sem nenhum ponto, e o total nunca passa de 100%. Aumenta a <b>chance</b>, não o dano do efeito.</li>'
    +'<li><b>Habilidade de '+c.skill+' (ataque):</b> cada nível dá +'+pctSkill+'% no dano final, multiplicando o ataque total (arma + pet + pontos). Vale o nível da habilidade, mais o bônus de itens e do pet.</li>'
    +'<li><b>Habilidade de Escudo (defesa):</b> cada nível dá +'+pctSkill+'% na defesa total (itens + pet + pontos). Vale o nível da habilidade, mais o bônus de itens e do pet.</li>'
    +'</ul><p class="hint">Você ganha '+RULES.pointsPerStep+' pontos a cada '+RULES.levelsPerStep+' níveis. As habilidades sobem treinando, não com estes pontos.</p>';
}
function buildScenarios(){ buildScenario('A'); buildScenario('B'); buildMarks(); buildPtsNote(); }

// ---------- resumo ----------
// Um par de barras, na ordem dos cartões. A escala começa no zero: o maior valor ocupa a largura toda, e um risco nele marca onde o outro termina.
// As barras são só desenho; o nome, o valor e a diferença estão em texto.
function duelo(titulo,valores,vence,notas){
  const max=Math.max(valores.A,valores.B)||1;
  return '<div class="duelo"><h3>'+titulo+'</h3>'+['A','B'].map(id=>{
    const outro=valores[id==='A'?'B':'A'];
    const risco=valores[id]===max&&outro<max*0.995?'<i class="risco" style="left:'+outro/max*100+'%"></i>':'';
    return '<div class="lado'+(vence===id?' venceu':'')+'"><div class="lado-t"><span>'+scHtml(id)+(S.active===id?' <em>ativo</em>':'')+notas[id]+'</span><b>'+fmt(valores[id])+'</b></div>'
      +'<div class="trilho" aria-hidden="true"><div class="barra" style="width:'+valores[id]/max*100+'%"></div>'+risco+'</div></div>';
  }).join('')+'</div>';
}
// Resposta em linguagem simples: o teste (outro) é melhor que o de hoje (atual)?
function renderSummary(act,oth,now,test,fNow,fTest,petOn){
  const el=document.getElementById('summary'); if(!el) return; const H=RULES.maxHuntHours;
  const v=buildVerdict(now,test,fNow,fTest), food=Math.ceil(fTest.total8)-Math.ceil(fNow.total8);
  let cls='', title='Dá quase no mesmo', why='A diferença de XP por hora é menor que 0,5%.';
  if(v.dies){ cls='neg'; title='Fique com “'+scHtml(act)+'”'; why='Com “'+scHtml(oth)+'” o seu personagem morre mais.'; }
  else if(v.winner==='test'){ cls='pos'; title='Vale a pena mudar para “'+scHtml(oth)+'”'; why='Você ganha '+fmt(v.diff,1)+'% mais XP por hora'+(food>0?', gastando '+fmt(food)+' comidas a mais em '+H+' h.':'.'); }
  else if(v.winner==='now'){ cls='neg'; title='Fique com “'+scHtml(act)+'”'; why='“'+scHtml(oth)+'” rende '+fmt(-v.diff,1)+'% menos XP por hora.'; }
  else if(food) why+=' “'+scHtml(oth)+'” gasta '+fmt(Math.abs(food))+' comidas a '+(food>0?'mais':'menos')+' em '+H+' h.';
  // As colunas seguem os cartões (A à esquerda, B à direita); quem muda de lado é o destaque do ativo.
  const sides=(a,b)=>act==='A'?[a,b]:[b,a]; // recebe (ativo, inativo)
  const line=(label,a,b,d=0)=>'<tr><td role="rowheader">'+label+'</td>'+sides(a,b).map(v=>'<td>'+fmt(v,d)+'</td>').join('')+'</tr>';
  const head=id=>'<th>'+scHtml(id)+'<small class="th-sub">'+(id===act?'ativo':'inativo')+'</small></th>';
  const group=label=>'<tr class="group"><th colspan="3">'+label+'</th></tr>';
  // Barras A x B: XP por hora e comidas da caçada. Ouro e horas por item andam quase junto com o XP: ficam em texto.
  const pair=(a,b)=>{ const [x,y]=sides(a,b); return {A:x,B:y}; };
  const xpH=pair(now.xpH,test.xpH), comidas=pair(Math.ceil(fNow.total8),Math.ceil(fTest.total8)), f=pair(fNow,fTest);
  const hi=barHighlights(act,v,xpH,comidas,f), notasXp={A:'',B:''}, notasComidas={A:'',B:''};
  const seta=(sinal,texto,leitor)=>' <span class="nota"><span aria-hidden="true">'+sinal+'</span> '+texto+leitor+'</span>';
  if(Math.abs(v.diff)>0.5) notasXp[oth]+=seta(v.diff>0?'▲':'▼',fmt(Math.abs(v.diff),1)+'%','<span class="sr-only"> '+(v.diff>0?'a mais':'a menos')+'</span>');
  ['A','B'].forEach(id=>{ if(diesMore(f[id],f[id==='A'?'B':'A'])) notasXp[id]+=' <span class="alerta"><span aria-hidden="true">⚠︎</span> morre mais</span>'; });
  if(food) notasComidas[food<0?oth:act]=seta('▼',fmt(Math.abs(food))+' a menos','');
  const miudo=(label,a,b,d=0)=>{ const val=pair(a,b); return '<div><dt>'+label+'</dt><dd>'+['A','B'].map(id=>'<span>'+scHtml(id)+' <b>'+fmt(val[id],d)+'</b></span>').join('')+'</dd></div>'; };
  // Uma tabela só para a caçada inteira.
  const need=f=>'<td class="'+(f.total8>S.stock?'neg':'')+'">'+fmt(Math.ceil(f.total8))+'</td>';
  const lasts=f=>f.total8>0?Math.min(H,S.stock/f.total8*H):H;
  let h='<h2>4. Resumo</h2><p class="big '+cls+'">'+title+'</p><p class="why">'+why+'</p>'
    +duelo('XP por hora',xpH,hi.xp,notasXp)
    +duelo('Comidas em '+H+' h <small>(menos é melhor)</small>',comidas,hi.food,notasComidas)
    +'<dl class="miudos">'+miudo('Ouro por hora',now.totalGoldH,test.totalGoldH)+miudo('Horas para cair 1 '+inm(S.target),1/now.tgtH,1/test.tgtH,1)+'</dl>'
    +'<table class="resumo on-'+act+'"><tr><th></th>'+head('A')+head('B')+'</tr>'
    +group('Caçada offline de '+H+' h (máximo do jogo)')
    +line('XP',now.xpH*H,test.xpH*H)+line('Ouro (solto + loot NPC)',now.totalGoldH*H,test.totalGoldH*H)+line('Abates',now.killsH*H,test.killsH*H)
    +line('Comidas do jogador ('+FOODS[S.huntFood].name+')',Math.ceil(fNow.player*H),Math.ceil(fTest.player*H))
    +(petOn?line('Comidas do pet (até ele morrer)',Math.ceil(fNow.pet),Math.ceil(fTest.pet)):'')
    +'<tr><td role="rowheader">Comidas necessárias (estoque: '+fmt(S.stock)+')</td>'+sides(need(fNow),need(fTest)).join('')+'</tr>'
    +line('Horas que o estoque dura (máx. '+H+')',lasts(fNow),lasts(fTest),1)+'</table>';
  [[act,fNow],[oth,fTest]].forEach(([id,f])=>{
    if(f.deaths>0) h+='<div class="warn">Com “'+scHtml(id)+'” o personagem morre. Use uma comida que cure mais, ou aumente defesa ou vida.</div>';
    else if(f.total8>S.stock) h+='<div class="warn">Com “'+scHtml(id)+'”, as suas '+fmt(S.stock)+' comidas não duram as '+H+' h.</div>'; });
  if(petOn){ const dead=[[act,fNow],[oth,fTest]].filter(([,f])=>isFinite(f.petLifeH));
    h+='<p class="hint">Pet '+PETS[S.petRarity].nome+' nível efetivo '+fmt(now.r.petEffLv)+' (vida '+fmt(now.r.petMaxHp)+', defesa '+fmt(now.r.petOwnDef)+'): '
      +(dead.length?dead.map(([id,f])=>'com “'+scHtml(id)+'” ele morre em '+(f.petLifeH*60<1?'menos de 1 min':'~'+fmt(f.petLifeH*60)+' min')+', depois de ~'+fmt(f.petLifeFoods,1)+' comidas').join('; ')+'. Pet morto não volta na mesma caçada.':'aguenta toda a caçada.')+'</p>'; }
  el.innerHTML=h;
  // O anunciador fala só o veredito. Com pontos a mais, o excesso vem na frente e o motivo fica de fora.
  const sobra=id=>Math.max(0,S[id].atk+S[id].def+S[id].hp+S[id].pas-earned());
  const excesso=['A','B'].filter(sobra).map(id=>scName(id)+': '+sobra(id)+(sobra(id)===1?' ponto':' pontos')+' de atributo a mais do que você tem.').join(' ');
  const dito=q=>el.querySelector(q).textContent.replace(/[“”]/g,'');
  anunciarMudanca('resultado',el.textContent+excesso,(excesso?excesso+' ':'')+dito('.big')+'.'+(excesso?'':' '+dito('.why')));
}

// ---------- faixa do celular ----------
// O resultado preso no pé da tela estreita (o CSS a esconde no computador). Some com o veredito e a barra de XP à vista.
// Digitando, encosta no teclado; se não der para saber onde o teclado está, se esconde. Não é anunciada: o veredito o anunciador já fala.
function renderStrip(act,oth,now,test,fNow,fTest){
  const el=document.getElementById('faixa'); if(!el) return;
  const t=stripText(scName(act),scName(oth),now,test,fNow,fTest);
  const pedaco=p=>{ const s=document.createElement('span');
    if(typeof p!=='string'){ s.className='faixa-nome'; s.textContent=p.n; }
    else if(p.startsWith('▲ ')){ const seta=document.createElement('span'); seta.setAttribute('aria-hidden','true'); seta.textContent='▲ '; s.append(seta,p.slice(2)); }
    else s.textContent=p;
    return s; };
  const linha=(classe,pedacos)=>{ const d=document.createElement('span'); d.className=classe; d.append(...pedacos.map(pedaco)); return d; };
  const ver=document.createElement('span'); ver.className='faixa-ver'; ver.innerHTML='Ver <span aria-hidden="true">↓</span>';
  el.dataset.tom=t.tone;
  el.replaceChildren(linha('faixa-1',t.first),linha('faixa-2',t.second),ver);
  placeStrip();
}
// O campo que abre teclado, o mesmo critério com que o CSS tira a barra de ferramentas da frente.
function typingField(){
  const a=document.activeElement;
  return a&&a.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"], [readonly])')?a:null;
}
let fullView=null, sawKeyboard=false, revealed=null, stripQueued=false;
function placeStrip(){
  const el=document.getElementById('faixa'); if(!el||!el.firstChild) return;
  const vv=window.visualViewport, campo=typingField(), toque=matchMedia('(pointer: coarse)').matches;
  const largura=Math.round(vv?vv.width:innerWidth), altura=vv?vv.height:innerHeight, topo=vv?vv.offsetTop:0, escala=vv?vv.scale:1;
  if(!campo){ sawKeyboard=false; revealed=null; if(escala<=1.01) fullView={w:largura,h:altura}; }
  el.classList.toggle('digitando',!!campo); el.classList.remove('teclado'); el.style.top=el.style.bottom=''; el.hidden=false;
  if(!el.offsetHeight){ el.hidden=true; return; } // computador: o CSS não a mostra
  let mostrar=true, teclado=false;
  if(campo&&toque){
    const full=vv&&fullView&&fullView.w===largura?fullView.h:null;
    el.classList.add('teclado');
    const y=keyboardTop({full,height:altura,top:topo,scale:escala,strip:el.offsetHeight});
    if(y!==null){
      sawKeyboard=teclado=true; el.style.top=y+'px'; el.style.bottom='auto';
      // Confere onde ela ficou de fato: fora da área visível, melhor não aparecer.
      const r=el.getBoundingClientRect(); mostrar=r.top>=topo-1&&r.bottom<=topo+altura+1;
    } else {
      el.classList.remove('teclado');
      // Teclado fechado pelo "voltar" com o campo ainda em foco: a faixa volta para o pé. Se ele nunca apareceu, não.
      mostrar=sawKeyboard&&full!==null&&escala<=1.01&&full-altura<120;
    }
  }
  if(mostrar){
    const titulo=document.querySelector('#summary .big'), barraXp=document.querySelector('#summary .duelo');
    const nav=document.querySelector('.site-nav'), pe=topo+altura-(!teclado&&nav?nav.offsetHeight:0);
    if(titulo&&barraXp&&titulo.getBoundingClientRect().top>=topo&&barraXp.getBoundingClientRect().bottom<=pe) mostrar=false;
  }
  el.hidden=!mostrar;
  // Uma vez por campo: se a faixa caiu em cima do que se está digitando, a página sobe o bastante.
  if(mostrar&&teclado&&revealed!==campo){
    revealed=campo;
    const sobra=campo.getBoundingClientRect().bottom+8-el.getBoundingClientRect().top;
    if(sobra>0) scrollBy({top:sobra,behavior:'instant'});
  }
}
function queueStrip(){ if(stripQueued) return; stripQueued=true; requestAnimationFrame(()=>{ stripQueued=false; placeStrip(); }); }
function buildStrip(){
  // Criada aqui, no fim do body: fora do calculadora.html, ela não muda a posição de nada na página do computador.
  const el=document.createElement('button'); el.type='button'; el.className='faixa'; el.id='faixa'; el.hidden=true; document.body.appendChild(el);
  // Sem isto o toque tira o foco do campo, o teclado fecha e a faixa sai de baixo do dedo antes do clique.
  el.addEventListener('mousedown',e=>e.preventDefault());
  // Rola até o resumo sem pôr "#summary" no endereço: o # é do link compartilhado e recarregaria a página.
  el.addEventListener('click',()=>{
    const resumo=document.getElementById('summary'); if(document.activeElement) document.activeElement.blur();
    resumo.tabIndex=-1; resumo.focus({preventScroll:true}); resumo.scrollIntoView({block:'start'});
  });
  ['scroll','resize'].forEach(t=>addEventListener(t,queueStrip,{passive:true}));
  if(window.visualViewport) ['scroll','resize'].forEach(t=>visualViewport.addEventListener(t,queueStrip,{passive:true}));
  ['focusin','focusout','toggle'].forEach(t=>document.addEventListener(t,queueStrip,true));
}

// ---------- resultado ----------
let timer=null; function schedule(){ clearTimeout(timer); timer=setTimeout(render,60); }
function render(){
  updatePts('A'); updatePts('B');
  const act=S.active, oth=act==='A'?'B':'A';
  renderClassCard(derive(S.A));
  renderPanelCheck(derive(S[S.active]));
  const overhead=RULES.cycleOverheadSec;
  const A=metrics(S.A,overhead), B=metrics(S.B,overhead);
  // Comida: golpes sorteados na simulação (defesa, passiva, marcas) e regra de comer do jogo; o pet gasta comida até morrer.
  const M={A,B}, H=RULES.maxHuntHours;
  const cfOf=(id,fk)=>{ const m=M[id], cf=countFoods(m.r,FOODS[fk].heal,m.dv.maxHp), pet=petFoodsOver(cf,m.encH*m.r.actsPerEnc,H);
    return {player:cf.player*m.encH, deaths:cf.playerDeaths*m.encH, petOver:pet.foods, petLifeH:pet.lifeHours, petLifeFoods:cf.petLifeEats}; };
  const foodsOf=(id,fk)=>{ const c=cfOf(id,fk); return {player:c.player, pet:c.petOver, total8:c.player*H+c.petOver, deaths:c.deaths, petLifeH:c.petLifeH, petLifeFoods:c.petLifeFoods}; };
  const fA=foodsOf('A',S.huntFood), fB=foodsOf('B',S.huntFood), petOn=S.petRarity!=='none'&&petEffLevel()>0;
  const fHead=id=>'<th>'+scHtml(id)+'<small class="th-sub">'+(id===act?'ativo':'inativo')+'</small></th>';
  let h='<table class="comidas on-'+act+'"><tr><th>Comida</th><th>Cura</th>'+fHead('A')+fHead('B')+'</tr>';
  Object.entries(FOODS).forEach(([k,fd])=>{ const a=foodsOf('A',k).total8, c=foodsOf('B',k).total8;
    h+=`<tr${k===S.huntFood?' class="sel"':''}><td role="rowheader">${fd.name}</td><td>${fd.heal}</td><td>${fmt(Math.ceil(a))}</td><td>${fmt(Math.ceil(c))}</td></tr>`; });
  h+='</table>';
  document.querySelector('#results').innerHTML=h;
  renderSummary(act,oth,M[act],M[oth],act==='A'?fA:fB,act==='A'?fB:fA,petOn);
  renderStrip(act,oth,M[act],M[oth],act==='A'?fA:fB,act==='A'?fB:fA);
  // golpes para matar
  const gHead=id=>'<th>'+scHtml(id)+': golpes<small class="th-sub">'+(id===act?'ativo':'inativo')+'</small></th><th>falta p/ −1 golpe</th>';
  let g='<p class="hint">Mostra quantos golpes cada conjunto de pontos precisa para derrubar cada monstro. Menos golpes significa matar mais rápido e ganhar mais XP por hora.</p>'
    +'<ul class="hint"><li><b>HP</b>: a vida do monstro. <b>Peso</b>: com que frequência ele aparece nesta caçada.</li>'
    +'<li><b>Golpes</b>: quantos acertos para matar; ao lado, o dano de cada um.</li>'
    +'<li><b>Falta p/ −1 golpe</b>: quanto de ataque a mais faria o monstro cair um golpe antes. Quanto menor o número, mais perto você está.</li></ul>'
    +'<table class="golpes on-'+act+'"><tr><th>Monstro</th><th>HP</th><th>Peso</th>'+gHead('A')+gHead('B')+'</tr>';
  const tw=Object.values(DATA.hunts[S.hunt].weights).reduce((a,b)=>a+b,0);
  monsKeys().forEach(m=>{
    const hp=DATA.monsters[m].hp, w=DATA.hunts[S.hunt].weights[m]/tw*100;
    const cell=(sc,dv)=>{ const dm=MARK.dmg[sc.marks[m].dmg]; const d=Math.round(dv.D*(1+dm/100)); const n=Math.ceil(hp/d);
      let gap='—'; if(n>1){ const need=hp/(n-1); const base=(need/(1+dm/100))/(dv.skillMult*CLS().eff*(1+S.dmgPct/100))-(S.weapon+S.petAtk+sc.atk); gap=base<=0?'0':'+'+Math.ceil(base)+' pts de ataque'; if(n-1<1) gap='—'; }
      return [`<td>${n} <span class="tag">${fmt(d)}/golpe</span></td>`,`<td>${gap}</td>`]; };
    const a=cell(S.A,A.dv), b=cell(S.B,B.dv);
    g+=`<tr><td role="rowheader">${nm(m)}</td><td>${fmt(hp)}</td><td>${fmt(w,0)}%</td>${a[0]}${a[1]}${b[0]}${b[1]}</tr>`;
  });
  g+='</table><p class="hint">A conta não inclui golpes críticos nem o splash, e já considera a marca de dano de cada monstro.</p>';
  document.querySelector('#hits').innerHTML=g; renderBoss(); saveState();
}
const STORE='veldrass-calc-v1';
const EDITABLE=['cls','level','weapon','magic','magicBonus','dmgPct','critChance','critMult','atkSpeed','itemsDef','shield','shieldBonus','defPct','hunt','huntEff','potionEff','amuletEff','xpGlobal','lootRate','fragments','boostMon','boostXp','boostLoot','target','horizon','stock','petLevel','petStars','bossN'];
const BOSS_STR={bossKey:BOSSES,huntFood:FOODS,petRarity:PETS,active:{A:1,B:1}};
function snapshot(){ const o={}; EDITABLE.forEach(k=>o[k]=S[k]); Object.keys(BOSS_STR).forEach(k=>o[k]=S[k]); o.petKeys=S.petKeys; o.marks=S.A.marks; o.parts=S.parts; o.partsOn=S.partsOn; ['A','B'].forEach(id=>{const s=S[id]; o[id]={atk:s.atk,def:s.def,hp:s.hp,pas:s.pas,name:s.name||''};}); return o; }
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
    S[id].name=typeof s.name==='string'?s.name.slice(0,SC_NAME_MAX):'';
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
    const done=()=>{ b1.textContent='Link copiado!'; anunciar('Link copiado!'); setTimeout(()=>b1.textContent='Copiar link com meus valores',2000); };
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(()=>prompt('Copie o link:',url)); else prompt('Copie o link:',url); };
  b2.hidden=viewingLink; // vendo um link, "restaurar" apagaria os dados do próprio usuário
  b2.onclick=()=>{ if(!confirm('Apagar os seus valores atuais e voltar aos padrões? Os builds salvos continuam.')) return; try{ localStorage.removeItem(STORE); }catch(e){} if(typeof apagarRascunho==='function') apagarRascunho(); openOwn(); };
}
function renderRules(){
  const el=document.getElementById('rulesbox'); if(!el) return;
  const mk=(t,v)=>'<tr><td role="rowheader">'+t+'</td><td>'+v+'</td></tr>';
  const data=document.querySelector('.footer-note time')?.textContent; // a data que o npm run paginas gravou no rodapé
  const cls=Object.values(CLASSES).map(c=>mk(c.nome+' — eficiência / dano recebido / HP / passiva','× '+fmt(c.eff,2)+' / × '+fmt(c.taken,2)+' / '+c.hpBase+' + '+c.hpLvl+' por nível / '+c.passiva.nome+' '+c.passiva.chance+'%')).join('');
  el.innerHTML='<details><summary>'+ICONE_CADEADO+' Regras fixas do jogo usadas nos cálculos (somente leitura)</summary><table class="rules">'
   +mk('Chance de acerto',fmt(RULES.hit*100)+'%')+mk('Duração base da ação',fmt(RULES.actionBaseMs/1000,1)+' s (mínimo '+fmt(RULES.actionMinMs/1000,1)+' s)')
   +mk('Espera base entre encontros',RULES.searchBaseSec+' s (redução máxima '+RULES.maxEfficiency+'%)')+mk('Monstros por encontro',RULES.encounterMin+' a '+RULES.encounterMax)
   +mk('Caçada máxima',RULES.maxHuntHours+' h')+mk('Bônus de dano por nível de skill de combate','+'+fmt(RULES.skillPerLevel*100,1)+'%')
   +mk('Ponto de atributo','ataque +1 · defesa +1 · vida +'+RULES.hpPerPoint+' HP · passiva +'+RULES.passivePerPoint+'%')+mk('Pontos de atributo ganhos',RULES.pointsPerStep+' a cada '+RULES.levelsPerStep+' níveis')
   +mk('Marcas do Bestiário — dano / XP / crítico / dano crítico','dano '+MARK.dmg.slice(1).join('/')+'% · XP '+MARK.xp.slice(1).join('/')+'% · crítico '+MARK.cc.slice(1).join('/')+'% · dano crít. '+MARK.cd.slice(1).join('/')+'%')
   +mk('Custo das marcas (nível 1/2/3)',COST.slice(1).join(' / ')+' pontos')+mk('Máximo de marcas por monstro',RULES.maxMarksPerMonster+' (remover de monstro Elite custa '+fmt(RULES.removeEliteGold)+' de ouro)')
   +mk('Bônus de XP por etapa do Bestiário (1 a 5)',STAGEXP.slice(1).join('% / ')+'%')+cls
   +'</table><p class="hint">Monstros e caçadas: lidos do config/game.php do repositório'+(data?' (valores de '+data+')':'')+'. Se o jogo for rebalanceado, estes dados ficam desatualizados.</p></details>';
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
  anunciar(el.textContent); // o aviso aparece já com o texto: o leitor de tela só fica sabendo pelo anunciador
  el.append(button('Voltar aos meus dados','button-primary',openOwn),
    button('Usar estes valores como meus','button-muted',()=>{
      // Guarda os dados atuais antes de substituir, para dar para voltar.
      let mine=null; try{ mine=JSON.parse(localStorage.getItem(STORE)); }catch(e){}
      if(mine&&!addSave('Antes do link ('+new Date().toLocaleString('pt-BR')+')',mine)) return;
      viewingLink=false; saveState(); openOwn(); }));
}
function buildSaves(){
  const el=document.getElementById('savesbox'); if(!el) return; const open=!!el.querySelector('details[open]'), volta=guardarFoco(el); el.innerHTML='';
  const box=advBox(el,'Meus builds salvos'), wrap=box.parentElement; wrap.classList.add('adv-section'); wrap.open=open;
  const form=document.createElement('form'); form.className='save-form';
  const name=document.createElement('input'); name.id='save-name'; name.maxLength=60; name.placeholder='Nome do build (ex.: Mago da Fortaleza)'; name.setAttribute('aria-label','Nome do build');
  const ok=button('Salvar valores atuais','button-primary',null); ok.id='save-ok'; ok.type='submit'; form.append(name,ok);
  form.onsubmit=ev=>{ ev.preventDefault(); const n=name.value.trim()||'Build de '+new Date().toLocaleString('pt-BR');
    if(readSaves().some(x=>x.name===n)&&!confirm('Já existe "'+n+'". Substituir?')) return;
    if(addSave(n,snapshot())){ buildSaves(); anunciar('Build salvo: '+n+'.'); } };
  box.appendChild(form);
  readSaves().forEach(item=>{
    const r=document.createElement('div'); r.className='save-row';
    const label=document.createElement('span'); label.textContent=item.name;
    r.append(label,
      button('Carregar','button-muted',()=>{ if(!confirm('Carregar "'+item.name+'"? Os valores atuais da calculadora serão substituídos.')) return;
        try{ localStorage.setItem(STORE,JSON.stringify(item.data)); }catch(e){ return; } openOwn(); }),
      button('Excluir','button-muted',()=>{ if(confirm('Excluir "'+item.name+'"?')&&writeSaves(readSaves().filter(x=>x.name!==item.name))){ buildSaves(); anunciar('Build excluído: '+item.name+'.'); } }));
    box.appendChild(r);
  });
  box.insertAdjacentHTML('beforeend','<p class="hint">Os builds ficam só neste navegador. Para levar tudo a outro aparelho, faça um <a href="/#backup">backup na página inicial</a>.</p>');
  volta(()=>wrap.querySelector('summary'));
}

// ---------- comida para world boss ----------
function selRow(parent,label,key,opts,onChange){
  const r=document.createElement('div'); r.className='row'; r.style.gridTemplateColumns='1fr 1fr'; r.innerHTML=`<label for="s-${key}">${label}</label>`;
  const sel=document.createElement('select'); sel.id='s-'+key; sel.innerHTML=opts.map(([v,t])=>`<option value="${v}">${t}</option>`).join(''); sel.value=S[key];
  sel.onchange=()=>{ S[key]=sel.value; if(onChange) onChange(); schedule(); }; r.appendChild(sel); parent.appendChild(r);
}
// ---------- comida para World Boss ----------
function buildBoss(){
  const el=document.getElementById('bossbox'); if(!el) return; el.innerHTML='';
  selRow(el,'Boss','bossKey',Object.entries(BOSSES).map(([k,b])=>[k,b.level+' · '+b.name]));
  numRow(el,'Participantes no evento','bossN',1,1);
  const out=document.createElement('div'); out.id='bossout'; el.appendChild(out); stripe(el);
}
// Quanto levar de cada comida, usando só ela, com a defesa de cada conjunto de pontos.
function renderBoss(){
  const out=document.getElementById('bossout'); if(!out) return;
  const act=S.active, ids=['A','B'];
  const r=Object.fromEntries(ids.map(id=>[id,bossFoodNeeded(S.bossKey,id,S.bossN,S.huntFood)]));
  const head=id=>'<th>'+scHtml(id)+'<small class="th-sub">'+(id===act?'ativo':'inativo')+'</small></th>';
  let h='<h3>Quantidade para os '+BOSS_BATTLE_SEC/60+' min de luta</h3><table class="comidas on-'+act+'"><tr><th>Comida</th><th>Cura</th>'+ids.map(head).join('')+'</tr>';
  Object.values(FOODS).forEach(f=>{ h+='<tr><td role="rowheader">'+f.name+'</td><td>'+f.heal+'</td>'+ids.map(id=>'<td>'+fmt(Math.ceil(r[id].total/f.heal))+'</td>').join('')+'</tr>'; });
  h+='</table>';
  ids.forEach(id=>{ if(r[id].maxHit>=r[id].maxHp) h+='<div class="warn">'+scHtml(id)+': um único golpe pode tirar toda a vida. Comida não adianta, aumente defesa ou vida.</div>'; });
  h+='<p class="hint">Estimativa, usando só a comida da linha. Golpes de alvo único acertam você em 1 de '+fmt(Math.max(1,Math.floor(S.bossN)||1))+' (participantes); golpes em área acertam todos. Não inclui comida do pet, resistência a veneno/fogo nem regeneração.</p>';
  out.innerHTML=h;
}
(async()=>{
  let linked=null; try{ linked=await readLink(); }catch(e){} // link quebrado: abre os dados do próprio usuário
  initState(linked); buildChar(); buildBoss(); buildHunt(); buildScenarios(); renderRules(); wireButtons(); buildLinkBanner(); buildSaves(); if(typeof buildImport==='function') buildImport(); buildStrip(); render();
})();
// Colar um link na mesma aba só troca o #: recarrega para passar pelo mesmo cuidado.
window.addEventListener('hashchange',()=>location.reload());

export { advBox, button, snapshot, openOwn, viewingLink, timer, STORE };

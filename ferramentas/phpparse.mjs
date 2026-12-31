// Parser estático de literais de array PHP (não executa nada).
export function parsePhp(text){
  let i=text.indexOf('return'); i=text.indexOf('[',i);
  const n=text.length;
  function ws(){ for(;;){ while(i<n&&/\s/.test(text[i]))i++;
    if((text[i]==='/'&&text[i+1]==='/')||text[i]==='#'){ while(i<n&&text[i]!=='\n')i++; continue;}
    if(text[i]==='/'&&text[i+1]==='*'){ i=text.indexOf('*/',i)+2; continue;}
    break;} }
  function str(){ const q=text[i++]; let s='';
    while(text[i]!==q){
      if(text[i]==='\\'){ i++; const c=text[i++];
        if(q==="'") s+=(c==="'"||c==='\\')?c:'\\'+c;
        else s+=({n:'\n',t:'\t','"':'"','\\':'\\','$':'$'})[c]??c;
      } else s+=text[i++];
    }
    i++; return s; }
  function value(){ ws(); { const cm=/^\((int|float|bool|string)\)\s*/.exec(text.slice(i,i+12)); if(cm){ i+=cm[0].length; ws(); } } const c=text[i]; if(c==="."&&text.startsWith("...",i)){ i+=3; let d=0; ws(); do{ if(text[i]==="(")d++; if(text[i]===")")d--; i++; }while(d>0); while(text[i]==="["){ i=text.indexOf("]",i)+1; } return null; }
    if(c==='[') return arr();
    if(c==="'"||c==='"') return str();
    if(/[-\d.]/.test(c)){ const m=/^-?(\d[\d_]*)?(\.\d+)?([eE][-+]?\d+)?/.exec(text.slice(i,i+40)); i+=m[0].length; let v=Number(m[0].replace(/_/g,'')); ws();
      if(/[*+\-\/]/.test(text[i])&&text[i+1]!=='>'){ const op=text[i++]; const r=value(); return op==='*'?v*r:op==='+'?v+r:op==='-'?v-r:v/r;} return v; }
    const m=/^\$?[A-Za-z_\\][\w\\:]*/.exec(text.slice(i,i+80)); if(!m) throw new Error('token @'+i+': '+text.slice(i,i+40));
    const id=m[0]; i+=id.length; ws();
    if(id==='true')return true; if(id==='false')return false; if(id==='null')return null;
    if(text[i]==='('){ i++; const args=[]; ws(); while(text[i]!==')'){ args.push(value()); ws(); if(text[i]===','){i++;ws();} } i++; return id==='env'?(args[1]??null):{__call:id,args}; }
    return {__const:id}; }
  function arr(){ const at=i; i++; const list=[]; const o={}; let idx=0, assoc=false; ws();
    while(text[i]!==']'){ const v=value(); ws();
      if(text[i]==='='&&text[i+1]==='>'){ i+=2; const val=value(); o[v]=val; assoc=true; if(typeof v==='number')idx=Math.max(idx,v+1);} else { o[idx]=v; if(list.length>1e6) throw new Error("loop @"+at+" "+text.slice(at,at+80)); list.push(v); idx++; }
      ws(); if(text[i]===','){i++;ws();} }
    i++; return assoc?o:list; }
  return arr();
}

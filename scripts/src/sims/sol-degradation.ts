export type SolVariant = "pente" | "nature" | "couvert";

interface SimConfig {
  titre: string;
  labelGauche: string;
  labelDroit: string;
  descGauche: string;
  descDroit: string;
  soilColorGauche: string;
  soilColorDroit: string;
  inclineDroit: boolean;
  vegGauche: boolean;
  resultatGauche: number;
  resultatDroit: number;
  conclusionFr: string;
}

const CONFIGS: Record<SolVariant, SimConfig> = {
  pente: {
    titre: "Influence de la pente sur la dégradation du sol",
    labelGauche: "Sol horizontal (0°)",
    labelDroit: "Sol incliné (30°)",
    descGauche: "0°",
    descDroit: "30°",
    soilColorGauche: "#8B6914",
    soilColorDroit: "#8B6914",
    inclineDroit: true,
    vegGauche: false,
    resultatGauche: 8,
    resultatDroit: 72,
    conclusionFr:
      "Le sol incliné perd beaucoup plus de particules que le sol horizontal. Plus la pente est forte, plus l&apos;eau entraîne de terre — c&apos;est l&apos;érosion hydrique.",
  },
  nature: {
    titre: "Influence de la nature du sol sur la dégradation du sol",
    labelGauche: "Sol argileux",
    labelDroit: "Sol sableux",
    descGauche: "argile",
    descDroit: "sable",
    soilColorGauche: "#8B6914",
    soilColorDroit: "#c8b040",
    inclineDroit: false,
    vegGauche: false,
    resultatGauche: 15,
    resultatDroit: 68,
    conclusionFr:
      "Le sol sableux perd beaucoup plus de particules que le sol argileux. Les grains de sable sont moins cohésifs et s&apos;érodent plus facilement.",
  },
  couvert: {
    titre: "Influence du couvert végétal sur la dégradation du sol",
    labelGauche: "Sol avec végétation",
    labelDroit: "Sol nu",
    descGauche: "végétation",
    descDroit: "sol nu",
    soilColorGauche: "#8B6914",
    soilColorDroit: "#8B6914",
    inclineDroit: false,
    vegGauche: true,
    resultatGauche: 5,
    resultatDroit: 75,
    conclusionFr:
      "Le sol nu perd beaucoup plus de particules que le sol couvert de végétation. Les racines maintiennent le sol et les feuilles freinent l&apos;impact des gouttes d&apos;eau.",
  },
};

export function buildSolDegradationSim(variant: SolVariant): string {
  const c = CONFIGS[variant];
  const inclineTransform = c.inclineDroit ? 'transform="rotate(-15 50 80)"' : "";

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>${c.titre}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,sans-serif;font-size:14px;background:#f8f6f2;color:#2c2a24;padding:12px;min-height:100vh}
h1{font-size:14px;font-weight:600;text-align:center;margin-bottom:10px;color:#1a1814;line-height:1.3}
.setup{display:flex;gap:10px;justify-content:center;margin-bottom:10px}
.col{flex:1;max-width:145px;display:flex;flex-direction:column;align-items:center;gap:3px}
.lbl{font-size:11px;font-weight:600;text-align:center;color:#3b6d11;min-height:28px;display:flex;align-items:center;justify-content:center}
.bottle{width:100%;max-width:120px}
.coll-lbl{font-size:10px;color:#5f5e5a;text-align:center}
.coll-val{font-size:12px;font-weight:700;color:#854f0b;text-align:center;min-height:16px}
.btn{display:block;width:100%;max-width:260px;margin:0 auto 10px;padding:11px;background:#1d9e75;color:#fff;border:none;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer}
.btn:active{background:#0f6e56}
.btn:disabled{background:#9fe1cb;cursor:default}
.results{background:#fff;border:1px solid #d3d1c7;border-radius:8px;padding:10px;margin-top:6px;display:none}
.results.show{display:block}
.results h2{font-size:12px;font-weight:600;margin-bottom:6px}
table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:8px}
th{background:#eaf3de;color:#27500a;padding:5px 6px;text-align:left;font-weight:600}
td{padding:5px 6px;border-bottom:1px solid #eee}
.concl{background:#eaf3de;border-left:3px solid #639922;padding:7px 9px;border-radius:4px;font-size:11px;line-height:1.5;color:#173404;display:none}
.note{font-size:10px;color:#5f5e5a;text-align:center;margin-top:8px;font-style:italic}
</style>
</head>
<body>
<h1>${c.titre}</h1>
<div class="setup">
  <div class="col">
    <div class="lbl">${c.labelGauche}</div>
    <svg class="bottle" viewBox="0 0 100 165" xmlns="http://www.w3.org/2000/svg">
      <circle id="dg1" cx="35" cy="8" r="4" fill="#3B8BD4" opacity="0"/>
      <circle id="dg2" cx="55" cy="5" r="3.5" fill="#3B8BD4" opacity="0"/>
      <circle id="dg3" cx="45" cy="11" r="3" fill="#3B8BD4" opacity="0"/>
      <rect x="20" y="20" width="60" height="90" rx="4" fill="#e8e4d8" stroke="#b4b2a9" stroke-width="1.5"/>
      <rect x="22" y="55" width="56" height="53" rx="2" fill="${c.soilColorGauche}" opacity="0.75"/>
      ${c.vegGauche ? `
      <ellipse cx="35" cy="55" rx="7" ry="4" fill="#3b6d11" opacity="0.8"/>
      <ellipse cx="55" cy="52" rx="8" ry="4" fill="#3b6d11" opacity="0.8"/>
      <ellipse cx="70" cy="55" rx="6" ry="3.5" fill="#3b6d11" opacity="0.7"/>
      <line x1="35" y1="55" x2="35" y2="68" stroke="#5a3e10" stroke-width="1.5"/>
      <line x1="55" y1="52" x2="55" y2="68" stroke="#5a3e10" stroke-width="1.5"/>
      <line x1="70" y1="55" x2="70" y2="68" stroke="#5a3e10" stroke-width="1.5"/>
      ` : ""}
      <rect id="wg" x="22" y="45" width="56" height="10" rx="2" fill="#3B8BD4" opacity="0"/>
      <rect x="44" y="110" width="12" height="16" fill="#c8c4b8" stroke="#b4b2a9" stroke-width="1"/>
      <text x="50" y="140" text-anchor="middle" font-size="9" fill="#5f5e5a">${c.descGauche}</text>
    </svg>
    <svg width="80" height="48" viewBox="0 0 80 48" xmlns="http://www.w3.org/2000/svg">
      <rect x="10" y="4" width="60" height="38" rx="4" fill="#f0ece0" stroke="#b4b2a9" stroke-width="1.5"/>
      <rect id="pg" x="11" y="42" width="58" height="0" rx="2" fill="${c.soilColorGauche}" opacity="0.8"/>
    </svg>
    <div class="coll-lbl">Récipient collecte</div>
    <div class="coll-val" id="vg">—</div>
  </div>

  <div class="col">
    <div class="lbl">${c.labelDroit}</div>
    <svg class="bottle" viewBox="0 0 100 165" xmlns="http://www.w3.org/2000/svg">
      <circle id="dd1" cx="35" cy="8" r="4" fill="#3B8BD4" opacity="0"/>
      <circle id="dd2" cx="55" cy="5" r="3.5" fill="#3B8BD4" opacity="0"/>
      <circle id="dd3" cx="45" cy="11" r="3" fill="#3B8BD4" opacity="0"/>
      <rect x="20" y="20" width="60" height="90" rx="4" fill="#e8e4d8" stroke="#b4b2a9" stroke-width="1.5" ${inclineTransform}/>
      <rect x="22" y="55" width="56" height="53" rx="2" fill="${c.soilColorDroit}" opacity="0.75" ${inclineTransform}/>
      <rect id="wd" x="22" y="45" width="56" height="10" rx="2" fill="#3B8BD4" opacity="0"/>
      <rect x="44" y="110" width="12" height="16" fill="#c8c4b8" stroke="#b4b2a9" stroke-width="1" ${inclineTransform}/>
      <text x="50" y="140" text-anchor="middle" font-size="9" fill="#5f5e5a">${c.descDroit}</text>
    </svg>
    <svg width="80" height="48" viewBox="0 0 80 48" xmlns="http://www.w3.org/2000/svg">
      <rect x="10" y="4" width="60" height="38" rx="4" fill="#f0ece0" stroke="#b4b2a9" stroke-width="1.5"/>
      <rect id="pd" x="11" y="42" width="58" height="0" rx="2" fill="${c.soilColorDroit}" opacity="0.8"/>
    </svg>
    <div class="coll-lbl">Récipient collecte</div>
    <div class="coll-val" id="vd">—</div>
  </div>
</div>

<button class="btn" id="btn" onclick="run()">Verser 100 ml d'eau</button>

<div class="results" id="results">
  <h2>Résultats</h2>
  <table>
    <tr><th>Configuration</th><th>Particules</th><th>Eau</th></tr>
    <tr><td>${c.labelGauche}</td><td id="rg">—</td><td id="og">—</td></tr>
    <tr><td>${c.labelDroit}</td><td id="rd">—</td><td id="od">—</td></tr>
  </table>
  <div class="concl" id="concl"><strong>Conclusion : </strong>${c.conclusionFr}</div>
</div>
<p class="note">Décris tes observations dans le chat avant de passer à l'analyse.</p>

<script>
var done=false;
var G=${c.resultatGauche}, D=${c.resultatDroit};
var phase=(new URLSearchParams(window.location.search).get('phase'))||'prediction';
function applyPhase(p){
  phase=p;
  var btn=document.getElementById('btn');
  var note=document.querySelector('.note');
  if(p==='prediction'){
    if(!done){btn.disabled=true;btn.style.background='#9fe1cb';}
    if(note)note.textContent='Fais ta prédiction dans le chat \u2014 tu lanceras l\u2019exp\u00e9rience en phase Observation.';
  } else {
    if(!done){btn.disabled=false;btn.style.background='';}
    if(note)note.textContent='D\u00e9cris tes observations dans le chat avant de passer \u00e0 l\u2019analyse.';
  }
}
window.addEventListener('message',function(e){if(e.data&&e.data.type==='phaseChange')applyPhase(e.data.phase);});
function anim(ids,delay){ids.forEach(function(id,i){setTimeout(function(){var e=document.getElementById(id);if(e){e.style.opacity='1';e.style.transition='transform 0.6s ease-in,opacity 0.6s';e.style.transform='translateY(55px)';setTimeout(function(){e.style.opacity='0';},500);}},delay+i*150);})}
function run(){
  if(done||phase==='prediction')return; done=true;
  var btn=document.getElementById('btn'); btn.disabled=true; btn.textContent='Exp\u00e9rience en cours\u2026';
  anim(['dg1','dg2','dg3'],0);
  anim(['dd1','dd2','dd3'],100);
  setTimeout(function(){
    var wg=document.getElementById('wg'),wd=document.getElementById('wd');
    if(wg){wg.style.opacity='0.55';wg.style.transition='opacity 0.4s';}
    if(wd){wd.style.opacity='0.55';wd.style.transition='opacity 0.4s';}
  },600);
  setTimeout(function(){
    var pg=document.getElementById('pg'),pd=document.getElementById('pd');
    if(pg){pg.style.height=(G*0.34)+'px';pg.style.transition='height 1.2s ease-out';}
    if(pd){pd.style.height=(D*0.17)+'px';pd.style.transition='height 1.2s ease-out';}
  },950);
  setTimeout(function(){
    document.getElementById('vg').textContent=G+' unit\u00e9s';
    document.getElementById('vd').textContent=D+' unit\u00e9s';
    document.getElementById('rg').textContent=G+' unit\u00e9s';
    document.getElementById('rd').textContent=D+' unit\u00e9s';
    document.getElementById('og').textContent=G<20?'Eau claire':'Eau trouble';
    document.getElementById('od').textContent=D>50?'Eau tr\u00e8s trouble':'Eau trouble';
    document.getElementById('results').classList.add('show');
    btn.textContent='Exp\u00e9rience termin\u00e9e';
    setTimeout(function(){document.getElementById('concl').style.display='block';},1400);
  },2300);
}
window.addEventListener('load',function(){applyPhase(phase);});
</script>
</body>
</html>`;
}

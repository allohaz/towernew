import * as THREE from 'three';
import { WORLD, WATER_Y, SEED, START_RES, WAVE_COUNT, PREP_TIME, FORTRESS_HP, FORTRESS_RADIUS, TOWER_ORDER, TOWERS, ENEMIES, type TowerKind, type Cost } from './config';
import { Noise } from './noise';
import { clamp, lerp } from './math';
import './style.css';

type Enemy = { mesh: THREE.Group; hp: number; maxHp: number; speed: number; damage: number; attackCd: number; attackTimer: number; reward: number; progress: number; kind: keyof typeof ENEMIES; bar: THREE.Mesh };
type Tower = { mesh: THREE.Group; kind: TowerKind; cooldown: number; hp: number };
type Projectile = { mesh: THREE.Mesh; target: Enemy; damage: number; speed: number; splash: number; slow: number; life: number };

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div id="game">
    <div id="topbar">
      <div class="brand"><span class="crest">✦</span><div><b>FRONTIER</b><small>LAST FORTRESS</small></div></div>
      <div class="stats">
        <div class="stat"><span>🪙</span><b id="gold">800</b><small>ЗОЛОТО</small></div>
        <div class="stat"><span>🪵</span><b id="wood">400</b><small>ДЕРЕВО</small></div>
        <div class="stat"><span>🪨</span><b id="stone">250</b><small>КАМЕНЬ</small></div>
        <div class="stat fortress-stat"><span>🛡</span><b id="fortress">1500</b><small>КРЕПОСТЬ</small></div>
      </div>
      <div class="wave-info"><small>ВОЛНА</small><b id="wave">0 / 6</b></div>
    </div>
    <div id="viewport"></div>
    <aside id="left-panel">
      <div class="panel-heading"><span>АРСЕНАЛ</span><small>ПОСТРОЙКА</small></div>
      <div id="tower-list"></div>
      <div class="hint">Выбери башню, затем нажми на свободное место на карте.</div>
      <div class="panel-heading objectives"><span>ОБОРОНА</span><small>СТАТУС</small></div>
      <div class="objective"><span>◆</span><div><b>Последняя крепость</b><small>Не дай врагам добраться до стен</small></div></div>
      <div class="objective"><span>⚔</span><div><b id="enemy-count">Врагов: 0</b><small id="status">Подготовь оборону</small></div></div>
      <button id="start-wave" class="primary">НАЧАТЬ ВОЛНУ <span>➜</span></button>
      <button id="cancel-build" class="secondary">ОТМЕНИТЬ ВЫБОР</button>
    </aside>
    <div id="bottom-hint">WASD — перемещение камеры <i>•</i> Колесо — масштаб <i>•</i> ЛКМ — строительство</div>
    <div id="toast" class="toast"></div>
    <div id="gameover" class="overlay hidden"><div class="modal"><div class="modal-icon">⚔</div><h1 id="end-title">КРЕПОСТЬ ПАЛА</h1><p id="end-text"></p><button id="restart" class="primary">ИГРАТЬ СНОВА</button></div></div>
  </div>
`;

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const goldEl = el<HTMLElement>('gold'), woodEl = el<HTMLElement>('wood'), stoneEl = el<HTMLElement>('stone');
const fortressEl = el<HTMLElement>('fortress'), waveEl = el<HTMLElement>('wave');
const statusEl = el<HTMLElement>('status'), enemyCountEl = el<HTMLElement>('enemy-count');
const viewport = el<HTMLDivElement>('viewport');
const toastEl = el<HTMLDivElement>('toast');

let resources: Cost = { ...START_RES };
let fortressHp = FORTRESS_HP;
let wave = 0;
let selected: TowerKind | null = null;
let gameEnded = false;
let waveActive = false;
let prepLeft = PREP_TIME;
let spawnQueue: Array<keyof typeof ENEMIES> = [];
let spawnTimer = 0;
let toastTimer = 0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ab5bd);
scene.fog = new THREE.Fog(0x9ab5bd, 500, 1550);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2500);
camera.position.set(260, 260, 350);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdceeff, 0x53613e, 2.0));
const sun = new THREE.DirectionalLight(0xffe6c1, 2.2);
sun.position.set(-250, 500, 180);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -600; sun.shadow.camera.right = 600;
sun.shadow.camera.top = 600; sun.shadow.camera.bottom = -600;
scene.add(sun);

const noise = new Noise(SEED);
function terrainHeight(x: number, z: number): number {
  const broad = noise.fbm(x * 0.002 + 12, z * 0.002 - 7, 5);
  const detail = noise.fbm(x * 0.012, z * 0.012, 3);
  const d = Math.hypot(x, z);
  const flatten = clamp((d - 100) / 160, 0, 1);
  return WATER_Y + (broad - 0.48) * 125 * flatten + (detail - 0.5) * 13 * flatten;
}
const terrainGeo = new THREE.PlaneGeometry(WORLD, WORLD, 100, 100);
terrainGeo.rotateX(-Math.PI / 2);
const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
const colors: number[] = [];
const c1 = new THREE.Color(0x607d45), c2 = new THREE.Color(0x8c9560), c3 = new THREE.Color(0x5c6e55);
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i);
  const h = terrainHeight(x, z);
  pos.setY(i, h);
  const col = c1.clone().lerp(c2, clamp((h - WATER_Y + 20) / 100, 0, 1));
  if (noise.perlin(x * 0.04, z * 0.04) > 0.76) col.lerp(c3, 0.35);
  colors.push(col.r, col.g, col.b);
}
terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
terrainGeo.computeVertexNormals();
const ground = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);

const water = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD), new THREE.MeshStandardMaterial({ color: 0x477f91, roughness: 0.35, transparent: true, opacity: 0.72 }));
water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y - 9; scene.add(water);

const pathPoints = [new THREE.Vector3(-520,0,-380), new THREE.Vector3(-300,0,-230), new THREE.Vector3(-120,0,-280), new THREE.Vector3(40,0,-120), new THREE.Vector3(210,0,-100), new THREE.Vector3(320,0,100), new THREE.Vector3(150,0,280), new THREE.Vector3(0,0,160)];
const curve = new THREE.CatmullRomCurve3(pathPoints);
const pathPts = curve.getPoints(240);
const pathGeo = new THREE.BufferGeometry().setFromPoints(pathPts.map(p => new THREE.Vector3(p.x, terrainHeight(p.x,p.z)+1.2, p.z)));
const path = new THREE.Mesh(pathGeo, new THREE.LineBasicMaterial({ color: 0xb9a17a, linewidth: 4 }));
scene.add(path);
const pathBed = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 13, 8, false), new THREE.MeshStandardMaterial({ color: 0x806d50, roughness: 1 }));
pathBed.position.y = 1.5; scene.add(pathBed);

function makeFortress(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x777d7d, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x343d43 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(33, 40, 18, 8), stoneMat);
  base.position.y = terrainHeight(0,160)+9; base.castShadow = true; g.add(base);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(17, 22, 65, 8), stoneMat);
  tower.position.y = base.position.y + 39; tower.castShadow = true; g.add(tower);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(22, 25, 8), new THREE.MeshStandardMaterial({color:0x75463a}));
  roof.position.y = tower.position.y + 44; roof.castShadow = true; g.add(roof);
  const gate = new THREE.Mesh(new THREE.BoxGeometry(15, 20, 3), dark);
  gate.position.set(0, base.position.y + 8, -39); g.add(gate);
  g.position.set(0,0,160); return g;
}
scene.add(makeFortress());

const towers: Tower[] = [];
const enemies: Enemy[] = [];
const projectiles: Projectile[] = [];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const plane = new THREE.Plane(new THREE.Vector3(0,1,0), -WATER_Y);
const buildPreview = new THREE.Mesh(new THREE.CylinderGeometry(8,8,1,24), new THREE.MeshBasicMaterial({color:0x6be0a4, transparent:true, opacity:0.45}));
buildPreview.visible = false; scene.add(buildPreview);

function makeTower(kind: TowerKind, x: number, z: number): THREE.Group {
  const def = TOWERS[kind];
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x62615a, roughness: 0.85 });
  const colorMat = new THREE.MeshStandardMaterial({ color: def.color, metalness: 0.2, roughness: 0.55 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 8, 8), baseMat);
  base.position.y = 4; base.castShadow = true; g.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(kind === 'cannon' ? 5 : 3.5, 5, kind === 'ballista' ? 23 : 17, 8), colorMat);
  shaft.position.y = kind === 'ballista' ? 19 : 16; shaft.castShadow = true; g.add(shaft);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(7, 8, 8), new THREE.MeshStandardMaterial({color:0x443d35}));
  cap.position.y = kind === 'ballista' ? 33 : 27; g.add(cap);
  if (kind === 'cannon') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(2.4,2.4,15,8), darkMaterial());
    barrel.rotation.x = Math.PI/2; barrel.position.set(0,18,-7); g.add(barrel);
  }
  g.position.set(x, terrainHeight(x,z), z);
  return g;
}
function darkMaterial() { return new THREE.MeshStandardMaterial({color:0x25292b, metalness:0.4}); }

function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.classList.add('visible');
  toastTimer = 2.4;
}
function updateUI(): void {
  goldEl.textContent = Math.floor(resources.gold).toString();
  woodEl.textContent = Math.floor(resources.wood).toString();
  stoneEl.textContent = Math.floor(resources.stone).toString();
  fortressEl.textContent = Math.max(0, Math.ceil(fortressHp)).toString();
  waveEl.textContent = `${wave} / ${WAVE_COUNT}`;
  enemyCountEl.textContent = `Врагов: ${enemies.length + spawnQueue.length}`;
  el<HTMLElement>('start-wave').textContent = waveActive ? 'ВОЛНА ИДЁТ…' : wave >= WAVE_COUNT ? 'ВСЕ ВОЛНЫ ПРОЙДЕНЫ' : `НАЧАТЬ ВОЛНУ  ➜`;
  el<HTMLButtonElement>('start-wave').disabled = waveActive || wave >= WAVE_COUNT || gameEnded;
}
function selectTower(kind: TowerKind | null): void {
  selected = kind;
  buildPreview.visible = !!kind;
  document.querySelectorAll<HTMLButtonElement>('.tower-choice').forEach(b => b.classList.toggle('selected', b.dataset.kind === kind));
}
function buildTower(kind: TowerKind, x: number, z: number): void {
  const def = TOWERS[kind];
  if (Math.hypot(x,z-160) < FORTRESS_RADIUS + 24 || curve.getUtoTmapping(0,1) < 0) { showToast('Слишком близко к крепости'); return; }
  const nearPath = curve.getPoints(100).some(p => Math.hypot(p.x-x,p.z-z) < 20);
  if (nearPath) { showToast('Нельзя строить на дороге'); return; }
  if (towers.some(t => Math.hypot(t.mesh.position.x-x,t.mesh.position.z-z) < 22)) { showToast('Здесь уже есть башня'); return; }
  if (resources.gold < def.cost.gold || resources.wood < def.cost.wood || resources.stone < def.cost.stone) { showToast('Недостаточно ресурсов'); return; }
  resources.gold -= def.cost.gold; resources.wood -= def.cost.wood; resources.stone -= def.cost.stone;
  const mesh = makeTower(kind,x,z); scene.add(mesh);
  towers.push({mesh,kind,cooldown:0,hp:def.hp});
  updateUI(); showToast(`${def.name} построена`);
}
function createEnemy(kind: keyof typeof ENEMIES): Enemy {
  const def = ENEMIES[kind];
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({color: kind==='goblin'?0x5b9b52:kind==='orc'?0x567d45:kind==='brute'?0x826b50:0x554b45, roughness:0.9});
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(kind==='brute'?5:3.5,kind==='brute'?10:6,4,8),bodyMat);
  body.position.y=8; body.castShadow=true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(kind==='brute'?4.5:3,12,8),bodyMat);
  head.position.y=16; head.castShadow=true; g.add(head);
  const barBg = new THREE.Mesh(new THREE.PlaneGeometry(13,2),new THREE.MeshBasicMaterial({color:0x321f1f,side:THREE.DoubleSide}));
  barBg.position.y=23; g.add(barBg);
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(12,1.3),new THREE.MeshBasicMaterial({color:0x5bd16e,side:THREE.DoubleSide}));
  bar.position.set(0,23.2,0.1); g.add(bar);
  const start = curve.getPointAt(0);
  g.position.set(start.x,terrainHeight(start.x,start.z),start.z);
  scene.add(g);
  return {mesh:g,hp:def.hp,maxHp:def.hp,speed:def.speed,damage:def.damage,attackCd:def.attackCd,attackTimer:0,reward:def.reward,progress:0,kind,bar};
}
function damageEnemy(enemy: Enemy, amount: number): void {
  enemy.hp -= amount;
  const scale = clamp(enemy.hp/enemy.maxHp,0,1);
  enemy.bar.scale.x = scale;
  enemy.bar.position.x = -6*(1-scale);
  if (enemy.hp <= 0) {
    scene.remove(enemy.mesh);
    const i=enemies.indexOf(enemy); if(i>=0) enemies.splice(i,1);
    resources.gold += enemy.reward;
    if (Math.random()<0.45) resources.wood += 8;
    if (Math.random()<0.3) resources.stone += 5;
    updateUI();
  }
}
function beginWave(): void {
  if (waveActive || wave>=WAVE_COUNT || gameEnded) return;
  wave++; waveActive=true; prepLeft=0;
  const count=5+wave*3;
  spawnQueue=[];
  for(let i=0;i<count;i++) {
    const r=Math.random();
    spawnQueue.push(wave>=4 && r<0.16?'ram':wave>=3 && r<0.38?'brute':wave>=2 && r<0.65?'orc':'goblin');
  }
  spawnTimer=0;
  statusEl.textContent=`Отбивай волну ${wave}`;
  updateUI(); showToast(`Волна ${wave} началась!`);
}
function finishGame(win: boolean): void {
  if(gameEnded) return;
  gameEnded=true; waveActive=false;
  el<HTMLElement>('end-title').textContent=win?'ПОБЕДА!':'КРЕПОСТЬ ПАЛА';
  el<HTMLElement>('end-text').textContent=win?'Ты защитил последний рубеж. Все шесть волн отбиты.':'Враги прорвали оборону. Попробуй изменить расположение башен.';
  el<HTMLDivElement>('gameover').classList.remove('hidden');
}
function updateEnemies(dt:number): void {
  for(const enemy of [...enemies]) {
    const total=curve.getLength();
    const next=enemy.progress + enemy.speed*dt/total;
    if(next>=1) {
      enemy.attackTimer+=dt;
      if(enemy.attackTimer>=enemy.attackCd) { fortressHp-=enemy.damage; enemy.attackTimer=0; updateUI(); }
      if(fortressHp<=0) finishGame(false);
    } else {
      enemy.progress=next;
      const p=curve.getPointAt(enemy.progress);
      enemy.mesh.position.set(p.x,terrainHeight(p.x,p.z),p.z);
      const tangent=curve.getTangentAt(enemy.progress);
      enemy.mesh.rotation.y=Math.atan2(tangent.x,tangent.z);
    }
  }
}
function updateTowers(dt:number): void {
  for(const tower of towers) {
    tower.cooldown-=dt;
    if(tower.cooldown>0) continue;
    const def=TOWERS[tower.kind];
    let target:Enemy|null=null, best=-1;
    for(const enemy of enemies) {
      const d=tower.mesh.position.distanceTo(enemy.mesh.position);
      if(d<def.range && enemy.progress>best) {target=enemy;best=enemy.progress;}
    }
    if(target) {
      tower.cooldown=def.cooldown;
      const projectile=new THREE.Mesh(new THREE.SphereGeometry(tower.kind==='cannon'?2.8:1.6,8,8),new THREE.MeshStandardMaterial({color:def.color,emissive:def.color,emissiveIntensity:0.35}));
      projectile.position.copy(tower.mesh.position); projectile.position.y+=tower.kind==='ballista'?29:23;
      scene.add(projectile);
      projectiles.push({mesh:projectile,target,damage:def.damage,speed:def.projSpeed,splash:def.splash,slow:def.slow,life:5});
    }
  }
}
function updateProjectiles(dt:number): void {
  for(const p of [...projectiles]) {
    p.life-=dt;
    if(!enemies.includes(p.target)||p.life<=0) {scene.remove(p.mesh);projectiles.splice(projectiles.indexOf(p),1);continue;}
    const target=p.target.mesh.position.clone(); target.y+=12;
    const delta=target.sub(p.mesh.position);
    const step=p.speed*dt;
    if(delta.length()<=step+2) {
      const impact=p.target.mesh.position.clone();
      if(p.splash>0) {
        for(const e of [...enemies]) if(e.mesh.position.distanceTo(impact)<p.splash) damageEnemy(e,p.damage);
      } else damageEnemy(p.target,p.damage);
      scene.remove(p.mesh);projectiles.splice(projectiles.indexOf(p),1);
    } else p.mesh.position.add(delta.normalize().multiplyScalar(step));
  }
}
function resize():void {
  const w=viewport.clientWidth,h=viewport.clientHeight;
  camera.aspect=w/h; camera.updateProjectionMatrix(); renderer.setSize(w,h);
}
window.addEventListener('resize',resize); resize();

const cameraTarget=new THREE.Vector3(0,0,0);
let cameraX=220,cameraZ=280,zoom=1;
const keys=new Set<string>();
window.addEventListener('keydown',e=>{keys.add(e.key.toLowerCase());});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
viewport.addEventListener('wheel',e=>{zoom=clamp(zoom+(e.deltaY>0?0.08:-0.08),0.55,1.8);});
function updateCamera(dt:number):void {
  const speed=240*dt;
  if(keys.has('w')||keys.has('arrowup')) cameraZ-=speed;
  if(keys.has('s')||keys.has('arrowdown')) cameraZ+=speed;
  if(keys.has('a')||keys.has('arrowleft')) cameraX-=speed;
  if(keys.has('d')||keys.has('arrowright')) cameraX+=speed;
  cameraX=clamp(cameraX,-620,620); cameraZ=clamp(cameraZ,-620,620);
  cameraTarget.set(cameraX,terrainHeight(cameraX,cameraZ),cameraZ);
  const offset=new THREE.Vector3(300*zoom,300*zoom,360*zoom);
  camera.position.copy(cameraTarget).add(offset);
  camera.lookAt(cameraTarget);
}
function getGroundPoint(event:PointerEvent):THREE.Vector3|null {
  const rect=renderer.domElement.getBoundingClientRect();
  pointer.x=((event.clientX-rect.left)/rect.width)*2-1;
  pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
  raycaster.setFromCamera(pointer,camera);
  const hit=new THREE.Vector3();
  return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-WATER_Y),hit)?hit:null;
}
renderer.domElement.addEventListener('pointermove',e=>{
  if(!selected)return;
  const p=getGroundPoint(e); if(!p)return;
  buildPreview.position.set(p.x,terrainHeight(p.x,p.z)+1,p.z);
  (buildPreview.material as THREE.MeshBasicMaterial).color.set(towers.some(t=>Math.hypot(t.mesh.position.x-p.x,t.mesh.position.z-p.z)<22)?0xff5555:0x6be0a4);
});
renderer.domElement.addEventListener('pointerdown',e=>{
  if(!selected||e.button!==0)return;
  const p=getGroundPoint(e); if(!p)return;
  buildTower(selected,p.x,p.z);
});
for(const kind of TOWER_ORDER) {
  const def=TOWERS[kind];
  const button=document.createElement('button');
  button.className='tower-choice'; button.dataset.kind=kind;
  button.innerHTML=`<span class="tower-icon">${kind==='arrow'?'➶':kind==='mage'?'✧':kind==='cannon'?'◉':'⚒'}</span><span class="tower-copy"><b>${def.name}</b><small>${def.desc}</small><small class="cost">🪙 ${def.cost.gold}　🪵 ${def.cost.wood}　🪨 ${def.cost.stone}</small></span><span class="range">${def.range}м</span>`;
  button.addEventListener('click',()=>selectTower(selected===kind?null:kind));
  el<HTMLDivElement>('tower-list').appendChild(button);
}
el<HTMLButtonElement>('start-wave').addEventListener('click',beginWave);
el<HTMLButtonElement>('cancel-build').addEventListener('click',()=>selectTower(null));
el<HTMLButtonElement>('restart').addEventListener('click',()=>location.reload());

let last=performance.now();
function animate(now:number):void {
  requestAnimationFrame(animate);
  const dt=Math.min((now-last)/1000,0.05); last=now;
  if(!gameEnded) {
    updateCamera(dt);
    if(waveActive) {
      spawnTimer-=dt;
      if(spawnQueue.length && spawnTimer<=0) {const kind=spawnQueue.shift()!; enemies.push(createEnemy(kind));spawnTimer=0.9;}
      updateEnemies(dt); updateTowers(dt); updateProjectiles(dt);
      if(spawnQueue.length===0&&enemies.length===0) {
        waveActive=false;
        if(wave>=WAVE_COUNT) finishGame(true);
        else {resources.gold+=100+wave*25;resources.wood+=50;resources.stone+=25;statusEl.textContent='Волна отбита — ресурсы пополнены';showToast('Волна отбита! Получены ресурсы.');}
        updateUI();
      }
    }
  }
  if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)toastEl.classList.remove('visible');}
  renderer.render(scene,camera);
}
updateUI(); requestAnimationFrame(animate);

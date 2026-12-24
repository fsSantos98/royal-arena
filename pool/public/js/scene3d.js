/**
 * Royal Sinuca 3D — Cena Three.js fotorrealista (Vice City Sunset Penthouse Lounge).
 * Texturas fotográficas locais, mapas PBR procedurais, ambiente PMREM customizado,
 * geometria torneada (LatheGeometry), tabelas K66 chanfradas, bar iluminado e partículas de giz.
 */

import * as THREE from 'three';
import {
  BALL_R,
  FELT_THEMES,
  HALF_L,
  HALF_W,
  POCKETS,
  TABLE_LEN,
  TABLE_SURFACE_Y,
  TABLE_WID,
} from '/pool/engine/constants.js';
import {
  createArtDecoPaintingTexture,
  createBallTexture,
  createBrushedMetalTexture,
  createContactShadowTexture,
  createFeltBumpTexture,
  createFeltTexture,
  createLeatherBumpTexture,
  createLightConeTexture,
  createMarbleTexture,
  createNeonSignTexture,
  createRugTexture,
  createSoftGlowTexture,
  createWoodBumpTexture,
  loadPhotoTexture,
} from './textures.js';

const ASSET_SUNSET = '/assets/vice_sunset_view_1798122764433.jpg';
const ASSET_WALNUT = '/assets/walnut_rail_grain_1798122765382.jpg';
const ASSET_FLOOR = '/assets/herringbone_wood_floor_1798122764296.jpg';

const _axis = new THREE.Vector3();
const _quatStep = new THREE.Quaternion();
const _camGoalPos = new THREE.Vector3();
const _camGoalLook = new THREE.Vector3();
const _curLook = new THREE.Vector3(0, TABLE_SURFACE_Y + 0.05, 0);
const _rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TABLE_SURFACE_Y + BALL_R));
const _rayHit = new THREE.Vector3();

function detectSoftwareGl() {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class PoolScene3D {
  constructor(mountEl) {
    this.mountEl = mountEl;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0f0d16');
    this.scene.fog = new THREE.FogExp2('#14111c', 0.042);

    const w = mountEl.clientWidth || window.innerWidth;
    const h = mountEl.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(45, w / Math.max(1, h), 0.05, 48);
    this.camera.position.set(-2.35, 1.72, 1.65);
    this.camera.lookAt(_curLook);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(w, h);
    mountEl.appendChild(this.renderer.domElement);

    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Ambiente PMREM customizado do Vice Sunset Lounge (reflexos reais nas bolas e latão!)
    this.scene.environment = this._buildLoungeEnvironment();
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = 0.62;
    }

    // Texturas PBR compartilhadas
    this.sharedWoodBump = createWoodBumpTexture(this.maxAniso, 2, 1);
    this.sharedLeatherBump = createLeatherBumpTexture(this.maxAniso);
    this.sharedBrushedBump = createBrushedMetalTexture(this.maxAniso);
    this.sharedMarbleTex = createMarbleTexture(this.maxAniso, 2, 1);
    this.sharedFeltBump = createFeltBumpTexture(this.maxAniso);
    this.sharedGlowTex = createSoftGlowTexture();

    this.sharedWalnutTex = loadPhotoTexture(ASSET_WALNUT, this.maxAniso, { repeatX: 2, repeatY: 1 });
    this.sharedBrassMat = new THREE.MeshPhysicalMaterial({
      color: '#dfb563',
      metalness: 0.95,
      roughness: 0.2,
      bumpMap: this.sharedBrushedBump,
      bumpScale: 0.0028,
      anisotropy: 0.55,
    });
    this.sharedLeatherMat = new THREE.MeshStandardMaterial({
      color: '#1e1416',
      roughness: 0.5,
      metalness: 0.06,
      bumpMap: this.sharedLeatherBump,
      bumpScale: 0.0055,
    });
    this.sharedMarbleMat = new THREE.MeshPhysicalMaterial({
      map: this.sharedMarbleTex,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
    });

    this.feltThemeId = 'vice';
    this.cameraMode = 'aim';
    this.orbitYaw = 0.65;
    this.orbitPitch = 0.48;
    this.orbitDist = 3.2;

    this.aimAngle = 0;
    this.cuePullback = 0;
    this.cueStrikeOffset = 0;
    this.cueVisible = true;
    this.shakeIntensity = 0;
    this.ballMeshes = new Map();
    this.ballShadows = new Map();
    this.pocketAnims = new Map();

    this._buildLighting();
    this._buildEnvironment();
    this._buildTable();
    this._buildChandelier();
    this._buildLoungeProps();
    this._buildCueStick();
    this._buildAimGuide();
    this._buildBallInHandRing();
    this._buildBalls();
    this._buildParticles();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
  }

  _buildLoungeEnvironment() {
    // Constrói cena HDR procedural refletindo o lustre dourado + pôr do sol Vice City
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#0c0e18');

    const addPanel = (w, h, colorHex, x, y, z, rx = 0, ry = 0, intensity = 1) => {
      const col = new THREE.Color(colorHex).multiplyScalar(intensity);
      const geo = new THREE.PlaneGeometry(w, h);
      const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      envScene.add(m);
      return m;
    };

    // 3 painéis quentes no teto (criam reflexos alongados icônicos nas bolas de bilhar!)
    addPanel(2.8, 0.7, '#fff1d4', -2.6, 5.2, 0, Math.PI / 2, 0, 3.6);
    addPanel(2.8, 0.7, '#fff1d4', 0, 5.2, 0, Math.PI / 2, 0, 4.2);
    addPanel(2.8, 0.7, '#fff1d4', 2.6, 5.2, 0, Math.PI / 2, 0, 3.6);

    // Pôr do sol coral-ouro vindo do leste (+X)
    addPanel(10, 4.2, '#ff8e53', 8.5, 2.2, 0, 0, -Math.PI / 2, 2.8);
    addPanel(8, 1.8, '#ffe09e', 8.3, 1.5, 0, 0, -Math.PI / 2, 3.8);

    // Crepúsculo magenta/índigo na parede norte (-Z)
    addPanel(10, 4.0, '#d96b6b', 0, 2.3, -8.5, 0, 0, 1.5);
    addPanel(10, 2.2, '#2a3c63', 0, 4.5, -8.5, 0, 0, 1.0);

    // Fill sutil turquesa do lado oeste (-X)
    addPanel(8, 3.2, '#2fa4b5', -8.5, 2.2, 0, 0, Math.PI / 2, 0.85);

    // Rebote escuro de nogueira no piso
    addPanel(16, 16, '#26150d', 0, -3.5, 0, -Math.PI / 2, 0, 0.8);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envTex = pmrem.fromScene(envScene, 0.025).texture;

    envScene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    pmrem.dispose();
    return envTex;
  }

  _buildLighting() {
    const hemi = new THREE.HemisphereLight('#85b6d4', '#2e1b12', 0.48);
    this.scene.add(hemi);

    // Luz principal quente do lustre sobre a mesa (com sombra suave em GPU)
    const key = new THREE.DirectionalLight('#ffdfb0', 1.18);
    key.position.set(0.35, 4.0, 0.72);
    key.castShadow = !this.isSoftwareGl;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 9;
    const d = 2.1;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.018;
    this.scene.add(key);

    // 3 luzes pontuais cálidas sob as cúpulas Tiffany (elevadas para acompanhar o lustre)
    for (const lx of [-0.68, 0, 0.68]) {
      const lamp = new THREE.PointLight('#ffce84', 1.15, 4.8, 1.65);
      lamp.position.set(lx, 2.02, 0);
      this.scene.add(lamp);
    }

    // Rim dourado-coral equilibrado vindo do pôr do sol (sem estourar o verniz das bordas)
    const sunsetRim = new THREE.DirectionalLight('#ff8c5a', 0.58);
    sunsetRim.position.set(5.5, 2.9, -1.5);
    this.scene.add(sunsetRim);

    // Fill suave frontal/turquesa para iluminar a bola branca contra o contraluz do sol
    const coolFill = new THREE.DirectionalLight('#9ad1ea', 0.42);
    coolFill.position.set(-4.2, 2.1, 2.8);
    this.scene.add(coolFill);

    // Luz quente discreta sobre o bar da parede oeste (-X)
    const barGlow = new THREE.PointLight('#ffaf5e', 1.05, 4.8, 1.6);
    barGlow.position.set(-4.5, 1.7, 0.2);
    this.scene.add(barGlow);
  }

  _buildEnvironment() {
    // 1) Piso em espinha de peixe fotográfico (carvalho defumado acetinado, sem brilho branco estourado)
    const floorTex = loadPhotoTexture(ASSET_FLOOR, this.maxAniso, { repeatX: 4, repeatY: 4 });
    const floorMat = new THREE.MeshPhysicalMaterial({
      map: floorTex,
      bumpMap: this.sharedWoodBump,
      bumpScale: 0.006,
      roughness: 0.52,
      metalness: 0.05,
      clearcoat: 0.14,
      clearcoatRoughness: 0.38,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Tapete Art Deco tecido sob a mesa (offset Y para zero Z-fighting)
    const rugTex = createRugTexture(this.maxAniso);
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(4.25, 2.85),
      new THREE.MeshPhysicalMaterial({
        map: rugTex,
        bumpMap: this.sharedFeltBump,
        bumpScale: 0.005,
        roughness: 0.95,
        metalness: 0.0,
        sheen: 0.3,
        sheenColor: new THREE.Color('#27434d'),
      })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.y = 0.007;
    rug.receiveShadow = true;
    this.scene.add(rug);

    // 2) Teto escuro cofre (nunca deixa vácuo em câmera livre/cinemática; acima da câmera aérea)
    const ceilingMat = new THREE.MeshStandardMaterial({ color: '#14131c', roughness: 0.92, metalness: 0.04 });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 4.65;
    this.scene.add(ceiling);

    // Vigas de madeira no teto para profundidade arquitetônica
    const beamMat = new THREE.MeshStandardMaterial({
      map: this.sharedWalnutTex,
      color: '#6e564a',
      roughness: 0.65,
    });
    for (const bx of [-3.4, -1.2, 1.2, 3.4]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 11), beamMat);
      beam.position.set(bx, 4.57, 0.2);
      this.scene.add(beam);
    }

    // 3) Paredes do lounge com lambri em nogueira americana fotográfica
    const wallMat = new THREE.MeshStandardMaterial({ color: '#181a24', roughness: 0.9, metalness: 0.04 });
    const wainscotMat = new THREE.MeshStandardMaterial({
      map: this.sharedWalnutTex,
      bumpMap: this.sharedWoodBump,
      bumpScale: 0.007,
      color: '#7e6050',
      roughness: 0.48,
      metalness: 0.04,
    });

    const addWall = (w, h, x, y, z, rotY = 0) => {
      const grp = new THREE.Group();
      const upper = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
      grp.add(upper);

      const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 1.06, 0.045), wainscotMat);
      lower.position.set(0, -h * 0.5 + 0.53, 0.022);
      grp.add(lower);

      // Friso superior de acabamento em nogueira/latão no lambri
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, 0.075), this.sharedBrassMat);
      cap.position.set(0, -h * 0.5 + 1.065, 0.03);
      grp.add(cap);

      grp.position.set(x, y, z);
      grp.rotation.y = rotY;
      this.scene.add(grp);
    };

    addWall(14, 4.7, 0, 2.35, -4.6, 0);
    addWall(14, 4.7, 0, 2.35, 5.2, Math.PI);
    addWall(11, 4.7, -5.8, 2.35, 0.3, Math.PI / 2);
    addWall(11, 4.7, 5.8, 2.35, 0.3, -Math.PI / 2);

    // 4) Janelas panorâmicas Vice City — vão central totalmente livre em frente ao sol dourado!
    const sunsetEastTex = loadPhotoTexture(ASSET_SUNSET, this.maxAniso, {
      repeatX: 1,
      repeatY: 0.78,
      offsetX: 0,
      offsetY: 0.22,
      clamp: true,
    });
    // Parede norte (-Z) mostra a continuação do horizonte e skyline Art Deco (sem duplicar o sol!)
    const sunsetBackTex = loadPhotoTexture(ASSET_SUNSET, this.maxAniso, {
      repeatX: 0.56,
      repeatY: 0.78,
      offsetX: 0.44,
      offsetY: 0.22,
      clamp: true,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#181312',
      roughness: 0.36,
      metalness: 0.72,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#fff1e6',
      transparent: true,
      opacity: 0.04,
      roughness: 0.06,
      metalness: 0.2,
      depthWrite: false,
    });
    const drapeMat = new THREE.MeshPhysicalMaterial({
      color: '#1c1b26',
      roughness: 0.92,
      sheen: 0.65,
      sheenColor: new THREE.Color('#47425c'),
      side: THREE.DoubleSide,
    });

    const addDrape = (grp, xPos, winH) => {
      for (let f = 0; f < 4; f++) {
        const fold = new THREE.Mesh(
          new THREE.CylinderGeometry(0.065, 0.078, winH + 0.95, 10),
          drapeMat
        );
        fold.position.set(xPos + (f - 1.5) * 0.095, -0.05, 0.19 + (f % 2) * 0.025);
        grp.add(fold);
      }
    };

    const makeWindowWall = (winW, winH, mullions, tex) => {
      const grp = new THREE.Group();
      const vista = new THREE.Mesh(
        new THREE.PlaneGeometry(winW, winH),
        new THREE.MeshBasicMaterial({ map: tex, color: '#fff4ea', toneMapped: false })
      );
      grp.add(vista);

      // Vidro sutil refletivo à frente da paisagem
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), glassMat);
      pane.position.z = 0.06;
      grp.add(pane);

      // Montantes laterais esbeltos (deixando o centro panorâmico sem divisão!)
      for (const mx of mullions) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.075, winH + 0.14, 0.13), frameMat);
        m.position.set(mx, 0, 0.05);
        grp.add(m);
      }
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.24, 0.15, 0.18), frameMat);
      topBar.position.set(0, winH * 0.5 + 0.04, 0.06);
      grp.add(topBar);

      // Soleira larga em mármore Nero Marquina
      const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.34, 0.085, 0.32), this.sharedMarbleMat);
      sill.position.set(0, -winH * 0.5 - 0.02, 0.11);
      grp.add(sill);

      addDrape(grp, -winW * 0.5 - 0.06, winH);
      addDrape(grp, winW * 0.5 + 0.06, winH);
      return grp;
    };

    // Sem barra central em nenhuma das janelas!
    const windowBack = makeWindowWall(7.6, 2.75, [-3.8, -1.85, 1.85, 3.8], sunsetBackTex);
    windowBack.position.set(0, 1.72, -4.52);
    this.scene.add(windowBack);

    // Janela Leste (+X): sol dourado posicionado perfeitamente acima das bolas na câmera de mira!
    const windowEast = makeWindowWall(7.2, 2.65, [-3.6, -1.95, 1.95, 3.6], sunsetEastTex);
    windowEast.position.set(5.72, 1.56, 0.0);
    windowEast.rotation.y = -Math.PI / 2;
    this.scene.add(windowEast);

    // Letreiro luminoso Art Deco acima da janela Leste
    const signTex = createNeonSignTexture(this.maxAniso);
    const signBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.66, 0.08),
      new THREE.MeshStandardMaterial({ color: '#101218', roughness: 0.4, metalness: 0.6 })
    );
    signBox.position.set(5.68, 3.88, 0.0);
    signBox.rotation.y = -Math.PI / 2;
    this.scene.add(signBox);

    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.94, 0.58),
      new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false })
    );
    signFace.position.set(5.63, 3.88, 0.0);
    signFace.rotation.y = -Math.PI / 2;
    this.scene.add(signFace);

    // Sombra suave de aterramento sob a mesa
    const tableShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 2.15),
      new THREE.MeshBasicMaterial({
        map: createContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    tableShadow.rotation.x = -Math.PI / 2;
    tableShadow.position.y = 0.011;
    this.scene.add(tableShadow);
  }

  _buildTable() {
    this.tableGroup = new THREE.Group();
    const theme = FELT_THEMES[this.feltThemeId] || FELT_THEMES.vice;

    // 1) Feltro worsted oficial com bump de trama + sheen sutil (lã penteada sob luz rasante)
    this.feltTex = createFeltTexture(theme, this.maxAniso);
    this.feltMat = new THREE.MeshPhysicalMaterial({
      map: this.feltTex,
      bumpMap: this.sharedFeltBump,
      bumpScale: 0.0042,
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.55,
      sheenRoughness: 0.88,
      sheenColor: new THREE.Color(theme.weaveLight),
    });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(TABLE_LEN + 0.09, 0.04, TABLE_WID + 0.09), this.feltMat);
    bed.position.y = TABLE_SURFACE_Y - 0.02;
    bed.receiveShadow = true;
    this.tableGroup.add(bed);

    // 2) Madeira nobre nogueira americana fotográfica + verniz acetinado realista (sem glare estourado)
    this.railWoodMat = new THREE.MeshPhysicalMaterial({
      map: this.sharedWalnutTex,
      bumpMap: this.sharedWoodBump,
      bumpScale: 0.0045,
      color: '#9c7158',
      roughness: 0.36,
      metalness: 0.03,
      clearcoat: 0.48,
      clearcoatRoughness: 0.24,
    });
    this.cushionMat = new THREE.MeshPhysicalMaterial({
      color: theme.cushion,
      bumpMap: this.sharedFeltBump,
      bumpScale: 0.0038,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.42,
      sheenColor: new THREE.Color(theme.base),
    });
    const pocketVoidMat = new THREE.MeshBasicMaterial({ color: '#030406' });

    const railH = 0.046;
    const railThick = 0.128;
    const cushThick = 0.042;
    const cushH = 0.038;

    // Normaliza UVs em caixas/extrusões para o veio de nogueira correr nítido ao longo de cada borda
    const makeCushionGeo = (length) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, cushH * 0.52);
      shape.lineTo(0.014, cushH * 0.96);
      shape.lineTo(cushThick, cushH);
      shape.lineTo(cushThick, 0);
      shape.lineTo(0.016, cushH * 0.18);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: length,
        bevelEnabled: true,
        bevelThickness: 0.0025,
        bevelSize: 0.002,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -length * 0.5);
      return geo;
    };

    const makeWoodRailGeo = (length) => {
      // BoxGeometry com UVs perfeitas de fábrica garante veio rico em todas as faces da nogueira!
      const geo = new THREE.BoxGeometry(railThick, railH, length);
      return geo;
    };

    const addSideRail = (xStart, xEnd, zSign) => {
      const segLen = xEnd - xStart;
      const midX = (xStart + xEnd) * 0.5;

      const cush = new THREE.Mesh(makeCushionGeo(segLen), this.cushionMat);
      cush.rotation.y = zSign > 0 ? -Math.PI / 2 : Math.PI / 2;
      cush.position.set(midX, TABLE_SURFACE_Y, zSign * HALF_W);
      cush.castShadow = !this.isSoftwareGl;
      cush.receiveShadow = true;
      this.tableGroup.add(cush);

      const wood = new THREE.Mesh(makeWoodRailGeo(segLen + 0.038), this.railWoodMat);
      wood.rotation.y = zSign > 0 ? -Math.PI / 2 : Math.PI / 2;
      wood.position.set(midX, TABLE_SURFACE_Y + railH * 0.5, zSign * (HALF_W + cushThick + railThick * 0.5 - 0.004));
      wood.castShadow = !this.isSoftwareGl;
      wood.receiveShadow = true;
      this.tableGroup.add(wood);

      // Marcadores em madrepérola/latão escovado (diamond sights)
      for (let i = 1; i <= 3; i++) {
        const dx = xStart + (segLen * i) / 4;
        const sight = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.004, 0.015), this.sharedBrassMat);
        sight.rotation.y = Math.PI / 4;
        sight.position.set(dx, TABLE_SURFACE_Y + railH + 0.002, zSign * (HALF_W + cushThick + railThick * 0.45));
        this.tableGroup.add(sight);
      }
    };

    const sideGap = 0.070;
    const cornerGap = 0.076;
    addSideRail(-HALF_L + cornerGap, -sideGap, -1);
    addSideRail(sideGap, HALF_L - cornerGap, -1);
    addSideRail(-HALF_L + cornerGap, -sideGap, 1);
    addSideRail(sideGap, HALF_L - cornerGap, 1);

    const addEndRail = (xSign) => {
      const segLen = TABLE_WID - cornerGap * 2;
      const cush = new THREE.Mesh(makeCushionGeo(segLen), this.cushionMat);
      cush.rotation.y = xSign > 0 ? 0 : Math.PI;
      cush.position.set(xSign * HALF_L, TABLE_SURFACE_Y, 0);
      cush.castShadow = !this.isSoftwareGl;
      cush.receiveShadow = true;
      this.tableGroup.add(cush);

      const wood = new THREE.Mesh(makeWoodRailGeo(segLen + 0.038), this.railWoodMat);
      wood.rotation.y = xSign > 0 ? 0 : Math.PI;
      wood.position.set(xSign * (HALF_L + cushThick + railThick * 0.5 - 0.004), TABLE_SURFACE_Y + railH * 0.5, 0);
      wood.castShadow = !this.isSoftwareGl;
      wood.receiveShadow = true;
      this.tableGroup.add(wood);

      for (let i = -1; i <= 1; i++) {
        const dz = i * (TABLE_WID / 4);
        const sight = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.004, 0.015), this.sharedBrassMat);
        sight.rotation.y = Math.PI / 4;
        sight.position.set(xSign * (HALF_L + cushThick + railThick * 0.45), TABLE_SURFACE_Y + railH + 0.002, dz);
        this.tableGroup.add(sight);
      }
    };
    addEndRail(-1);
    addEndRail(1);

    // 3) 6 caçapas com colarinho de couro texturizado + aro de latão alinhado
    for (const p of POCKETS) {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.9, 0.048, 32), pocketVoidMat);
      hole.position.set(p.x, TABLE_SURFACE_Y - 0.019, p.z);
      this.tableGroup.add(hole);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(p.r + 0.007, 0.014, 14, 32),
        this.sharedLeatherMat
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(p.x, TABLE_SURFACE_Y + 0.022, p.z);
      this.tableGroup.add(collar);

      const brassTrim = new THREE.Mesh(
        new THREE.TorusGeometry(p.r + 0.02, 0.0085, 14, 32),
        this.sharedBrassMat
      );
      brassTrim.rotation.x = Math.PI / 2;
      brassTrim.position.set(p.x, TABLE_SURFACE_Y + 0.032, p.z);
      this.tableGroup.add(brassTrim);

      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(p.r + 0.007, p.r * 0.72, 0.17, 18),
        this.sharedLeatherMat
      );
      basket.position.set(p.x, TABLE_SURFACE_Y - 0.105, p.z);
      this.tableGroup.add(basket);
    }

    // Cantoneiras sólidas de latão escovado perfeitamente unidas às bordas de nogueira
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(0.148, railH + 0.004, 0.148),
          this.sharedBrassMat
        );
        cap.position.set(sx * (HALF_L + 0.094), TABLE_SURFACE_Y + railH * 0.5 + 0.001, sz * (HALF_W + 0.094));
        this.tableGroup.add(cap);

        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 10), this.sharedBrassMat);
        rivet.position.set(sx * (HALF_L + 0.14), TABLE_SURFACE_Y + railH + 0.004, sz * (HALF_W + 0.14));
        this.tableGroup.add(rivet);
      }
    }

    // 4) Gabinete / saia robusta em nogueira com friso duplo em latão
    const apronW = TABLE_LEN + 0.29;
    const apronD = TABLE_WID + 0.29;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(apronW, 0.2, apronD), this.railWoodMat);
    apron.position.y = TABLE_SURFACE_Y - 0.13;
    apron.castShadow = !this.isSoftwareGl;
    apron.receiveShadow = true;
    this.tableGroup.add(apron);

    const upperTrim = new THREE.Mesh(new THREE.BoxGeometry(apronW + 0.016, 0.018, apronD + 0.016), this.sharedBrassMat);
    upperTrim.position.y = TABLE_SURFACE_Y - 0.044;
    this.tableGroup.add(upperTrim);

    const lowerTrim = new THREE.Mesh(new THREE.BoxGeometry(apronW + 0.012, 0.012, apronD + 0.012), this.sharedBrassMat);
    lowerTrim.position.y = TABLE_SURFACE_Y - 0.218;
    this.tableGroup.add(lowerTrim);

    // 5) 4 pernas torneadas clássicas (LatheGeometry) apoiadas exatamente em y = 0
    const legTopY = TABLE_SURFACE_Y - 0.22;
    const footH = 0.036;
    const bodyH = legTopY - footH;
    const legProfile = [
      new THREE.Vector2(0.056, 0),
      new THREE.Vector2(0.068, bodyH * 0.08),
      new THREE.Vector2(0.060, bodyH * 0.18),
      new THREE.Vector2(0.082, bodyH * 0.45),
      new THREE.Vector2(0.112, bodyH * 0.65),
      new THREE.Vector2(0.086, bodyH * 0.78),
      new THREE.Vector2(0.104, bodyH * 0.90),
      new THREE.Vector2(0.098, bodyH),
    ];
    const legGeo = new THREE.LatheGeometry(legProfile, 24);
    const legCoords = [
      [-HALF_L + 0.22, -HALF_W + 0.12],
      [HALF_L - 0.22, -HALF_W + 0.12],
      [-HALF_L + 0.22, HALF_W - 0.12],
      [HALF_L - 0.22, HALF_W - 0.12],
    ];
    for (const [lx, lz] of legCoords) {
      const leg = new THREE.Mesh(legGeo, this.railWoodMat);
      leg.position.set(lx, footH, lz);
      leg.castShadow = !this.isSoftwareGl;
      this.tableGroup.add(leg);

      // Colar decorativo de latão no torno da perna
      const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.008, 10, 24), this.sharedBrassMat);
      collarRing.rotation.x = Math.PI / 2;
      collarRing.position.set(lx, footH + bodyH * 0.18, lz);
      this.tableGroup.add(collarRing);

      // Pé nivelador em latão assentado em y = 0
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.084, footH, 22), this.sharedBrassMat);
      foot.position.set(lx, footH * 0.5, lz);
      this.tableGroup.add(foot);
    }

    this.scene.add(this.tableGroup);
  }

  _buildChandelier() {
    const grp = new THREE.Group();
    const shadeMat = new THREE.MeshPhysicalMaterial({
      color: '#0e484a',
      metalness: 0.22,
      roughness: 0.24,
      clearcoat: 0.85,
      side: THREE.DoubleSide,
    });
    const innerShadeMat = new THREE.MeshBasicMaterial({ color: '#ffdfa0', side: THREE.BackSide });
    const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
    const coneTex = createLightConeTexture();
    const coneMat = new THREE.MeshBasicMaterial({
      map: coneTex,
      transparent: true,
      opacity: 0.048,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Altura real de salão (2.22..2.52m) para nunca bloquear câmeras cinematográficas!
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 1.62, 18), this.sharedBrassMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 2.48;
    grp.add(bar);

    for (const bx of [-0.82, 0.82]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 12), this.sharedBrassMat);
      cap.position.set(bx, 2.48, 0);
      grp.add(cap);
    }

    for (const rx of [-0.52, 0.52]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 2.16, 12), this.sharedBrassMat);
      rod.position.set(rx, 3.56, 0);
      grp.add(rod);

      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.035, 0.06, 18), this.sharedBrassMat);
      canopy.position.set(rx, 4.62, 0);
      grp.add(canopy);
    }

    // 3 cúpulas sino curvas Tiffany de alta resolução (48 segmentos)
    const bellPts = [
      new THREE.Vector2(0.036, 0.25),
      new THREE.Vector2(0.052, 0.21),
      new THREE.Vector2(0.095, 0.14),
      new THREE.Vector2(0.18, 0.06),
      new THREE.Vector2(0.24, 0),
    ];
    const bellGeo = new THREE.LatheGeometry(bellPts, 48);

    for (const sx of [-0.68, 0, 0.68]) {
      const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.044, 0.08, 18), this.sharedBrassMat);
      holder.position.set(sx, 2.45, 0);
      grp.add(holder);

      const shade = new THREE.Mesh(bellGeo, shadeMat);
      shade.position.set(sx, 2.17, 0);
      grp.add(shade);

      const inner = new THREE.Mesh(bellGeo, innerShadeMat);
      inner.scale.setScalar(0.96);
      inner.position.set(sx, 2.172, 0);
      grp.add(inner);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.0085, 16, 48), this.sharedBrassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(sx, 2.17, 0);
      grp.add(rim);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.054, 16, 12), bulbMat);
      bulb.position.set(sx, 2.24, 0);
      grp.add(bulb);

      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.84, 1.48, 24, 1, true),
        coneMat
      );
      cone.position.set(sx, 1.43, 0);
      grp.add(cone);
    }

    this.chandelierGroup = grp;
    this.scene.add(grp);
  }

  _buildLoungeProps() {
    const walnutMat = new THREE.MeshPhysicalMaterial({
      map: this.sharedWalnutTex,
      bumpMap: this.sharedWoodBump,
      bumpScale: 0.005,
      color: '#8f6954',
      roughness: 0.34,
      clearcoat: 0.55,
    });

    // 1) Bar de luxo iluminado na parede oeste (-X)
    const barGrp = new THREE.Group();
    const barBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.04, 3.8), walnutMat);
    barBody.position.y = 0.52;
    barGrp.add(barBody);

    // Painéis ripados verticais decorativos na frente do bar
    for (let z = -1.75; z <= 1.75; z += 0.14) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.94, 0.06), walnutMat);
      slat.position.set(0.32, 0.5, z);
      barGrp.add(slat);
    }

    // Tampo de mármore Nero Marquina + filete LED quente sob o balcão
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.055, 3.96), this.sharedMarbleMat);
    barTop.position.set(0.04, 1.068, 0);
    barGrp.add(barTop);

    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 0.015, 3.8),
      new THREE.MeshBasicMaterial({ color: '#ffd08a' })
    );
    ledStrip.position.set(0.34, 1.03, 0);
    barGrp.add(ledStrip);

    // Prateleiras iluminadas com garrafas em vidro colorido (LatheGeometry)
    const shelfMat = new THREE.MeshStandardMaterial({ color: '#1b1615', roughness: 0.45, metalness: 0.3 });
    for (const sy of [1.55, 2.02]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 3.1), shelfMat);
      shelf.position.set(-0.46, sy, 0);
      barGrp.add(shelf);
    }

    const bottlePts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.042, 0),
      new THREE.Vector2(0.044, 0.14),
      new THREE.Vector2(0.016, 0.21),
      new THREE.Vector2(0.015, 0.27),
      new THREE.Vector2(0.019, 0.28),
    ];
    const bottleGeo = new THREE.LatheGeometry(bottlePts, 12);
    const bottleColors = ['#c96f1e', '#1a6845', '#8b1e24', '#c7e3ec', '#d48d29'];
    for (let i = 0; i < 11; i++) {
      const z = -1.25 + i * 0.25;
      const sy = i % 2 === 0 ? 1.565 : 2.035;
      const bMat = new THREE.MeshPhysicalMaterial({
        color: bottleColors[i % bottleColors.length],
        roughness: 0.08,
        metalness: 0.05,
        transparent: true,
        opacity: 0.88,
        clearcoat: 1.0,
      });
      const b = new THREE.Mesh(bottleGeo, bMat);
      b.position.set(-0.44, sy, z);
      b.scale.set(0.95 + (i % 3) * 0.08, 0.88 + (i % 4) * 0.09, 0.95 + (i % 3) * 0.08);
      barGrp.add(b);
    }
    barGrp.position.set(-5.15, 0, 0.2);
    this.scene.add(barGrp);

    // 2) Suporte de tacos na parede ao lado do bar
    const rackGrp = new THREE.Group();
    const rackWood = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.25, 0.92), walnutMat);
    rackGrp.add(rackWood);
    const spareWood = new THREE.MeshStandardMaterial({ color: '#dec096', roughness: 0.34 });
    const buttMat = new THREE.MeshStandardMaterial({ color: '#2b150e', roughness: 0.24 });
    for (let i = 0; i < 4; i++) {
      const zOff = -0.3 + i * 0.2;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 1.48, 8), spareWood);
      shaft.position.set(0.07, 0.12, zOff);
      rackGrp.add(shaft);
      const butt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.015, 0.56, 8), buttMat);
      butt.position.set(0.07, -0.34, zOff);
      rackGrp.add(butt);
    }
    rackGrp.position.set(-5.7, 1.62, -2.55);
    this.scene.add(rackGrp);

    // Quadro Art Deco emoldurado em latão na parede oeste sul
    const artTex = createArtDecoPaintingTexture(this.maxAniso);
    const artFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.96, 1.24), this.sharedBrassMat);
    artFrame.position.set(-5.74, 2.08, 3.05);
    this.scene.add(artFrame);
    const artCanvas = new THREE.Mesh(
      new THREE.PlaneGeometry(1.14, 0.86),
      new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.72 })
    );
    artCanvas.position.set(-5.7, 2.08, 3.05);
    artCanvas.rotation.y = Math.PI / 2;
    this.scene.add(artCanvas);

    // 3) Banquetas de bar em latão escovado e couro texturizado
    const addStool = (x, z) => {
      const s = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 0.032, 22), this.sharedBrassMat);
      base.position.y = 0.016;
      s.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.7, 14), this.sharedBrassMat);
      pole.position.y = 0.36;
      s.add(pole);
      const footrest = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.011, 8, 22), this.sharedBrassMat);
      footrest.rotation.x = Math.PI / 2;
      footrest.position.y = 0.25;
      s.add(footrest);
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.195, 0.088, 24), this.sharedLeatherMat);
      cushion.position.y = 0.74;
      s.add(cushion);
      const piping = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.008, 8, 24), this.sharedBrassMat);
      piping.rotation.x = Math.PI / 2;
      piping.position.y = 0.705;
      s.add(piping);
      s.position.set(x, 0, z);
      this.scene.add(s);
    };
    addStool(-4.15, -0.8);
    addStool(-4.15, 0.45);
    addStool(-4.15, 1.55);
    addStool(3.15, -2.55);

    // 4) Mesa bistrô de mármore com copo de whisky (longe da linha da câmera de mira!)
    const bistro = new THREE.Group();
    const bBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.03, 20), this.sharedBrassMat);
    bBase.position.y = 0.015;
    bistro.add(bBase);
    const bPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.68, 12), this.sharedBrassMat);
    bPole.position.y = 0.36;
    bistro.add(bPole);
    const bTop = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.27, 0.032, 24), this.sharedMarbleMat);
    bTop.position.y = 0.71;
    bistro.add(bTop);
    const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.007, 8, 24), this.sharedBrassMat);
    bRim.rotation.x = Math.PI / 2;
    bRim.position.y = 0.71;
    bistro.add(bRim);

    // Copo Old-Fashioned com whisky âmbar
    const coaster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.005, 16),
      this.sharedLeatherMat
    );
    coaster.position.set(0.07, 0.728, 0.05);
    bistro.add(coaster);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.033, 0.088, 18),
      new THREE.MeshPhysicalMaterial({
        color: '#f2f7fa',
        transparent: true,
        opacity: 0.34,
        roughness: 0.04,
        clearcoat: 1.0,
      })
    );
    glass.position.set(0.07, 0.774, 0.05);
    bistro.add(glass);

    const whisky = new THREE.Mesh(
      new THREE.CylinderGeometry(0.033, 0.030, 0.042, 16),
      new THREE.MeshPhysicalMaterial({ color: '#c46a1a', roughness: 0.08, transparent: true, opacity: 0.88 })
    );
    whisky.position.set(0.07, 0.752, 0.05);
    bistro.add(whisky);

    bistro.position.set(-2.95, 0, -2.75);
    this.scene.add(bistro);

    // 5) Palmeiras Kentia realistas com frondes curvas arqueadas
    const addPalm = (px, pz, scale = 1) => {
      const palm = new THREE.Group();
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.19, 0.46, 20),
        new THREE.MeshStandardMaterial({ color: '#2a2625', roughness: 0.72, metalness: 0.08 })
      );
      pot.position.y = 0.23;
      palm.add(pot);

      const soil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.04, 16),
        new THREE.MeshStandardMaterial({ color: '#1c1510', roughness: 0.96 })
      );
      soil.position.y = 0.445;
      palm.add(soil);

      const trunkMat = new THREE.MeshStandardMaterial({ color: '#5b4231', roughness: 0.88 });
      const leafMat = new THREE.MeshStandardMaterial({
        color: '#1b573b',
        roughness: 0.56,
        side: THREE.DoubleSide,
      });

      const stemDefs = [
        [0, 0, 1.15, 0.08],
        [0.06, -0.05, 0.96, -0.14],
        [-0.06, 0.04, 0.85, 0.16],
      ];
      for (const [sx, sz, h, tilt] of stemDefs) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.03, h, 8), trunkMat);
        stem.position.set(sx, 0.44 + h * 0.5, sz);
        stem.rotation.z = tilt;
        palm.add(stem);

        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + tilt * 4.5;
          // Folhas estreitas e elegantes arqueadas (Kentia real, sem aspecto de placa larga!)
          const fGeo = new THREE.PlaneGeometry(0.095, 0.88, 1, 7);
          const pos = fGeo.attributes.position;
          for (let v = 0; v < pos.count; v++) {
            const vy = pos.getY(v) + 0.44; // 0 -> 0.88
            const t = vy / 0.88;
            const taper = Math.sin(t * Math.PI) * (1 - t * 0.35);
            pos.setX(v, pos.getX(v) * (0.18 + taper));
            pos.setZ(v, t * 0.32 - t * t * 0.52);
            pos.setY(v, vy * 0.78);
          }
          fGeo.computeVertexNormals();
          const frond = new THREE.Mesh(fGeo, leafMat);
          frond.position.set(sx, 0.44 + h * 0.94, sz);
          frond.rotation.order = 'YXZ';
          frond.rotation.y = a;
          frond.rotation.x = 0.88 + (i % 2) * 0.24;
          palm.add(frond);
        }
      }
      palm.scale.setScalar(scale);
      palm.position.set(px, 0, pz);
      this.scene.add(palm);
    };
    addPalm(-4.25, -3.5, 1.08);
    addPalm(4.65, -3.35, 0.95);

    // 6) Triângulo de madeira apoiado perto do bar
    const triGrp = new THREE.Group();
    const triMat = walnutMat;
    for (let i = 0; i < 3; i++) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 0.018), triMat);
      const a = (i / 3) * Math.PI * 2;
      side.position.set(Math.cos(a) * 0.092, 0.092 + Math.sin(a) * 0.092, 0);
      side.rotation.z = a + Math.PI / 2;
      triGrp.add(side);
    }
    triGrp.position.set(-4.85, 1.1, -1.2);
    triGrp.rotation.y = 0.55;
    triGrp.rotation.x = -0.18;
    this.scene.add(triGrp);

    // 7) Dois cubos de giz Master azul sobre a borda da mesa
    const chalkMat = new THREE.MeshStandardMaterial({ color: '#2b7de9', roughness: 0.96 });
    const chalkWrap = new THREE.MeshStandardMaterial({ color: '#e8e4da', roughness: 0.72 });
    const addChalk = (x, z, rot) => {
      const g = new THREE.Group();
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.024), chalkWrap);
      g.add(cube);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.005, 0.023), chalkMat);
      top.position.y = 0.011;
      g.add(top);
      g.position.set(x, TABLE_SURFACE_Y + 0.058, z);
      g.rotation.y = rot;
      this.scene.add(g);
    };
    addChalk(HALF_L + 0.09, HALF_W - 0.16, 0.42);
    addChalk(-HALF_L - 0.088, -HALF_W + 0.22, -0.3);
  }

  _buildCueStick() {
    this.cueGroup = new THREE.Group();
    const shaftGrp = new THREE.Group();

    const tipMat = new THREE.MeshStandardMaterial({ color: '#3b82f6', roughness: 0.92 });
    const ferruleMat = new THREE.MeshPhysicalMaterial({ color: '#f5f1e6', roughness: 0.22, clearcoat: 0.4 });
    const mapleMat = new THREE.MeshPhysicalMaterial({
      color: '#e2c598',
      bumpMap: this.sharedWoodBump,
      bumpScale: 0.0018,
      roughness: 0.28,
      clearcoat: 0.45,
    });
    const buttMat = new THREE.MeshPhysicalMaterial({
      map: this.sharedWalnutTex,
      color: '#6b3e2e',
      roughness: 0.2,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
    });
    const wrapMat = new THREE.MeshStandardMaterial({
      color: '#13141a',
      bumpMap: this.sharedLeatherBump,
      bumpScale: 0.004,
      roughness: 0.88,
    });

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0064, 0.0068, 0.012, 14), tipMat);
    tip.rotation.z = Math.PI / 2;
    tip.position.x = -0.006;
    shaftGrp.add(tip);

    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0072, 0.022, 14), ferruleMat);
    ferrule.rotation.z = Math.PI / 2;
    ferrule.position.x = -0.023;
    shaftGrp.add(ferrule);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0108, 0.72, 16), mapleMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.x = -0.394;
    shaftGrp.add(shaft);

    const joint = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.0112, 0.032, 16), this.sharedBrassMat);
    joint.rotation.z = Math.PI / 2;
    joint.position.x = -0.77;
    shaftGrp.add(joint);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.0112, 0.0132, 0.28, 16), buttMat);
    forearm.rotation.z = Math.PI / 2;
    forearm.position.x = -0.926;
    shaftGrp.add(forearm);

    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.0133, 0.0145, 0.3, 16), wrapMat);
    wrap.rotation.z = Math.PI / 2;
    wrap.position.x = -1.216;
    shaftGrp.add(wrap);

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0155, 0.12, 16), buttMat);
    tail.rotation.z = Math.PI / 2;
    tail.position.x = -1.426;
    shaftGrp.add(tail);

    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.014, 0.024, 16), wrapMat);
    bumper.rotation.z = Math.PI / 2;
    bumper.position.x = -1.498;
    shaftGrp.add(bumper);

    shaftGrp.rotation.z = 0.075;
    this.cueStickInner = shaftGrp;
    this.cueGroup.add(shaftGrp);
    this.scene.add(this.cueGroup);
  }

  _buildAimGuide() {
    this.aimGroup = new THREE.Group();
    const y = TABLE_SURFACE_Y + 0.004;

    const mainLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, y, 0),
      new THREE.Vector3(1, y, 0),
    ]);
    this.aimMainMat = new THREE.LineBasicMaterial({ color: '#fef3c7', transparent: true, opacity: 0.9 });
    this.aimMainLine = new THREE.Line(mainLineGeo, this.aimMainMat);
    this.aimGroup.add(this.aimMainLine);

    this.ghostRingMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostRing = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 0.8, BALL_R * 1.0, 32), this.ghostRingMat);
    this.ghostRing.rotation.x = -Math.PI / 2;
    this.ghostRing.position.y = y + 0.001;
    this.aimGroup.add(this.ghostRing);

    const targetGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, y, 0),
      new THREE.Vector3(0.4, y, 0),
    ]);
    this.targetLineMat = new THREE.LineBasicMaterial({ color: '#2dd4bf', transparent: true, opacity: 0.95 });
    this.targetLine = new THREE.Line(targetGeo, this.targetLineMat);
    this.aimGroup.add(this.targetLine);

    const deflGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, y, 0),
      new THREE.Vector3(0.25, y, 0),
    ]);
    this.deflectLineMat = new THREE.LineBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.65 });
    this.deflectLine = new THREE.Line(deflGeo, this.deflectLineMat);
    this.aimGroup.add(this.deflectLine);

    this.scene.add(this.aimGroup);
  }

  _buildBallInHandRing() {
    this.bihMat = new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.bihRing = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.25, BALL_R * 1.65, 32), this.bihMat);
    this.bihRing.rotation.x = -Math.PI / 2;
    this.bihRing.position.y = TABLE_SURFACE_Y + 0.006;
    this.bihRing.visible = false;
    this.scene.add(this.bihRing);
  }

  _buildBalls() {
    // Geometria de alta resolução para silhuetas perfeitas em resina fenólica
    const ballGeo = new THREE.SphereGeometry(BALL_R, 44, 30);
    const shadowGeo = new THREE.PlaneGeometry(BALL_R * 2.55, BALL_R * 2.55);
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.64,
    });

    for (let id = 0; id <= 15; id++) {
      const tex = createBallTexture(id, this.maxAniso);
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.045,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.024,
        envMapIntensity: 1.48,
      });
      const mesh = new THREE.Mesh(ballGeo, mat);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = true;
      mesh.visible = false;
      this.scene.add(mesh);
      this.ballMeshes.set(id, mesh);

      const sh = new THREE.Mesh(shadowGeo, shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = TABLE_SURFACE_Y + 0.0018;
      sh.visible = false;
      this.scene.add(sh);
      this.ballShadows.set(id, sh);
    }
  }

  _buildParticles() {
    // 1) Poeira dourada ambiente flutuando sob o lustre (atmosfera cinematográfica)
    const moteCount = 46;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 3.4;
      motePos[i * 3 + 1] = TABLE_SURFACE_Y + 0.25 + Math.random() * 1.45;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 1.9;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      map: this.sharedGlowTex,
      color: '#ffe1a8',
      size: 0.024,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.motes);

    // 2) Explosão de pó de giz azul no impacto da tacada
    const chalkCount = 30;
    this.chalkVel = [];
    const chalkPos = new Float32Array(chalkCount * 3);
    for (let i = 0; i < chalkCount; i++) {
      chalkPos[i * 3 + 1] = -10;
      this.chalkVel.push(new THREE.Vector3());
    }
    const chalkGeo = new THREE.BufferGeometry();
    chalkGeo.setAttribute('position', new THREE.BufferAttribute(chalkPos, 3));
    this.chalkMat = new THREE.PointsMaterial({
      map: this.sharedGlowTex,
      color: '#a8d8ff',
      size: 0.042,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.chalkLife = 0;
    this.chalkPoints = new THREE.Points(chalkGeo, this.chalkMat);
    this.scene.add(this.chalkPoints);
  }

  _updateEffects(dt, elapsed) {
    // Flutuação sutil da poeira sob a luz
    if (this.motes) {
      const attr = this.motes.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + Math.sin(elapsed * 0.4 + i) * 0.0005;
        if (y > TABLE_SURFACE_Y + 1.72) y = TABLE_SURFACE_Y + 0.25;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }

    // Dissipação do pó de giz pós-tacada
    if (this.chalkLife > 0) {
      this.chalkLife = Math.max(0, this.chalkLife - dt * 1.5);
      const attr = this.chalkPoints.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        const v = this.chalkVel[i];
        v.multiplyScalar(Math.pow(0.08, dt));
        v.y -= 0.08 * dt;
        attr.setXYZ(i, attr.getX(i) + v.x * dt, attr.getY(i) + v.y * dt, attr.getZ(i) + v.z * dt);
      }
      attr.needsUpdate = true;
      this.chalkMat.opacity = this.chalkLife * 0.65;
    }

    // Decaimento do shake de câmera na saída forte
    if (this.shakeIntensity > 0.0001) {
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    } else {
      this.shakeIntensity = 0;
    }
  }

  setFeltTheme(themeId) {
    const theme = FELT_THEMES[themeId];
    if (!theme) return;
    this.feltThemeId = themeId;
    if (this.feltTex) this.feltTex.dispose();
    this.feltTex = createFeltTexture(theme, this.maxAniso);
    this.feltMat.map = this.feltTex;
    this.feltMat.sheenColor.set(theme.weaveLight);
    this.feltMat.needsUpdate = true;
    this.cushionMat.color.set(theme.cushion);
    this.cushionMat.sheenColor.set(theme.base);
  }

  triggerPocketAnimation(ballId, x, z) {
    this.pocketAnims.set(ballId, { t: 0, startX: x, startZ: z });
  }

  clearPocketAnimations() {
    this.pocketAnims.clear();
  }

  syncBalls(balls, dt = 1 / 60) {
    const seen = new Set();
    for (const b of balls) {
      seen.add(b.id);
      const mesh = this.ballMeshes.get(b.id);
      const sh = this.ballShadows.get(b.id);
      if (!mesh || !sh) continue;

      if (b.pocketed) {
        const anim = this.pocketAnims.get(b.id);
        if (anim && anim.t < 1) {
          anim.t = Math.min(1, anim.t + dt * 3.8);
          mesh.visible = true;
          mesh.position.set(anim.startX, TABLE_SURFACE_Y + BALL_R - anim.t * 0.16, anim.startZ);
          mesh.scale.setScalar(Math.max(0.01, 1 - anim.t * 0.55));
          sh.visible = false;
        } else {
          mesh.visible = false;
          sh.visible = false;
        }
        continue;
      }

      mesh.visible = true;
      mesh.scale.setScalar(1);
      mesh.position.set(b.x, TABLE_SURFACE_Y + BALL_R, b.z);

      const speed = Math.hypot(b.vx, b.vz);
      if (speed > 0.004) {
        const angle = (speed * dt) / BALL_R;
        _axis.set(b.vz / speed, 0, -b.vx / speed).normalize();
        _quatStep.setFromAxisAngle(_axis, angle);
        mesh.quaternion.premultiply(_quatStep);
      }

      sh.visible = true;
      sh.position.set(b.x, TABLE_SURFACE_Y + 0.0018, b.z);
    }

    for (let id = 0; id <= 15; id++) {
      if (!seen.has(id)) {
        const mesh = this.ballMeshes.get(id);
        const sh = this.ballShadows.get(id);
        if (mesh) mesh.visible = false;
        if (sh) sh.visible = false;
      }
    }
  }

  updateCue(cueBall, angleRad, power01, visible, dt = 1 / 60) {
    this.aimAngle = angleRad;
    this.cueVisible = visible && cueBall && !cueBall.pocketed;
    this.cueGroup.visible = this.cueVisible;
    if (!this.cueVisible) return;

    this.cuePullback = THREE.MathUtils.damp(this.cuePullback, power01 * 0.36, 16, dt);
    this.cueStrikeOffset = THREE.MathUtils.damp(this.cueStrikeOffset, 0, 18, dt);

    const distBehind = BALL_R + 0.036 + this.cuePullback - this.cueStrikeOffset;
    this.cueGroup.position.set(cueBall.x, TABLE_SURFACE_Y + BALL_R + 0.004, cueBall.z);
    this.cueGroup.rotation.y = -angleRad;
    this.cueStickInner.position.x = -distBehind;
  }

  fireCueStrikeVisual(cueBall = null, angleRad = 0, power01 = 0.65) {
    this.cueStrikeOffset = 0.088;

    // Pó de giz sutil + leve tremor de impacto em tacadas fortes
    if (cueBall && this.chalkPoints) {
      const dx = Math.cos(angleRad);
      const dz = Math.sin(angleRad);
      const ox = cueBall.x - dx * BALL_R;
      const oy = TABLE_SURFACE_Y + BALL_R + 0.004;
      const oz = cueBall.z - dz * BALL_R;
      const attr = this.chalkPoints.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        attr.setXYZ(i, ox, oy, oz);
        const spread = 0.14 + Math.random() * 0.42 * power01;
        const a = Math.random() * Math.PI * 2;
        this.chalkVel[i].set(
          Math.cos(a) * spread + dx * 0.12,
          0.06 + Math.random() * 0.24,
          Math.sin(a) * spread + dz * 0.12
        );
      }
      attr.needsUpdate = true;
      this.chalkLife = 1.0;
    }

    if (power01 > 0.55) {
      this.shakeIntensity = Math.min(0.028, (power01 - 0.5) * 0.048);
    }
  }

  updateAimGuide(prediction, legalTargetIds, visible) {
    this.aimGroup.visible = Boolean(visible && prediction);
    if (!this.aimGroup.visible) return;

    const y = TABLE_SURFACE_Y + 0.004;
    const mainPos = this.aimMainLine.geometry.attributes.position;
    mainPos.setXYZ(0, prediction.cueStartX, y, prediction.cueStartZ);
    mainPos.setXYZ(1, prediction.ghostX, y, prediction.ghostZ);
    mainPos.needsUpdate = true;

    this.ghostRing.position.set(prediction.ghostX, y + 0.001, prediction.ghostZ);

    if (prediction.hitType === 'ball') {
      const isLegal = !legalTargetIds || legalTargetIds.includes(prediction.targetBallId);
      const col = isLegal ? '#2dd4bf' : '#fb7185';
      this.ghostRingMat.color.set(isLegal ? '#facc15' : '#fb7185');
      this.targetLineMat.color.set(col);
      this.aimMainMat.color.set(isLegal ? '#fef3c7' : '#fda4af');

      const tLen = 0.28 + prediction.cutFactor * 0.42;
      const tPos = this.targetLine.geometry.attributes.position;
      tPos.setXYZ(0, prediction.targetStartX, y, prediction.targetStartZ);
      tPos.setXYZ(1, prediction.targetStartX + prediction.targetDirX * tLen, y, prediction.targetStartZ + prediction.targetDirZ * tLen);
      tPos.needsUpdate = true;
      this.targetLine.visible = true;

      const dLen = 0.16 + (1 - prediction.cutFactor) * 0.26;
      const dPos = this.deflectLine.geometry.attributes.position;
      dPos.setXYZ(0, prediction.ghostX, y, prediction.ghostZ);
      dPos.setXYZ(1, prediction.ghostX + prediction.cueDeflectX * dLen, y, prediction.ghostZ + prediction.cueDeflectZ * dLen);
      dPos.needsUpdate = true;
      this.deflectLine.visible = true;
    } else {
      this.ghostRingMat.color.set('#e2e8f0');
      this.aimMainMat.color.set('#fef3c7');
      this.targetLine.visible = false;
      this.deflectLine.visible = false;
    }
  }

  updateBallInHandRing(visible, x = 0, z = 0, valid = true) {
    this.bihRing.visible = visible;
    if (!visible) return;
    this.bihRing.position.set(x, TABLE_SURFACE_Y + 0.006, z);
    this.bihMat.color.set(valid ? '#34d399' : '#fb7185');
  }

  raycastTable(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (this.raycaster.ray.intersectPlane(_rayPlane, _rayHit)) {
      return { x: _rayHit.x, z: _rayHit.z };
    }
    return null;
  }

  updateCamera(cueBall, angleRad, isRolling, dt = 1 / 60, elapsed = 0) {
    this._updateEffects(dt, elapsed);

    const mode = this.cameraMode;
    const dx = Math.cos(angleRad);
    const dz = Math.sin(angleRad);

    // Oculta o lustre e cones de luz na câmera aérea para visão tática totalmente desobstruída
    if (this.chandelierGroup) {
      this.chandelierGroup.visible = mode !== 'overhead';
    }

    if (mode === 'title') {
      const a = elapsed * 0.14 - 2.38;
      _camGoalPos.set(Math.cos(a) * 2.75, 1.56, Math.sin(a) * 2.02);
      _camGoalLook.set(0.35, TABLE_SURFACE_Y + 0.08, -0.15);
    } else if (mode === 'overhead') {
      _camGoalPos.set(0, 3.95, 0.08);
      _camGoalLook.set(0, TABLE_SURFACE_Y, 0);
    } else if (mode === 'orbit') {
      const r = this.orbitDist;
      _camGoalPos.set(
        Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * r,
        TABLE_SURFACE_Y + Math.sin(this.orbitPitch) * r,
        Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * r
      );
      _camGoalLook.set(0, TABLE_SURFACE_Y + 0.04, 0);
    } else if (mode === 'cinematic' || (mode === 'aim' && isRolling)) {
      // Plano panorâmico baixo estilo GTA 6 sob o lustre (sem obstrução visual!)
      _camGoalPos.set(-0.62, 1.44, 2.42);
      if (cueBall && !cueBall.pocketed) {
        _camGoalLook.set(cueBall.x * 0.28 + 0.22, TABLE_SURFACE_Y + 0.02, cueBall.z * 0.25);
      } else {
        _camGoalLook.set(0.22, TABLE_SURFACE_Y + 0.02, 0);
      }
    } else {
      // Mira sobre o ombro / taco (GTA 6): bola branca acima do dock + pôr do sol ao fundo
      if (cueBall && !cueBall.pocketed) {
        const isPortrait = this.camera.aspect < 0.85;
        const backDist = isPortrait ? 1.58 : 1.46;
        const camH = isPortrait ? 0.62 : 0.56;
        const lookDrop = isPortrait ? -0.12 : -0.16;
        _camGoalPos.set(cueBall.x - dx * backDist, TABLE_SURFACE_Y + camH, cueBall.z - dz * backDist);
        _camGoalLook.set(cueBall.x + dx * 1.05, TABLE_SURFACE_Y + lookDrop, cueBall.z + dz * 1.05);
      } else {
        _camGoalPos.set(-2.1, 1.55, 1.45);
        _camGoalLook.set(0, TABLE_SURFACE_Y, 0);
      }
    }

    const lambda = mode === 'title' ? 3.5 : 6.2;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoalPos.x, lambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoalPos.y, lambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoalPos.z, lambda, dt);

    _curLook.x = THREE.MathUtils.damp(_curLook.x, _camGoalLook.x, lambda, dt);
    _curLook.y = THREE.MathUtils.damp(_curLook.y, _camGoalLook.y, lambda, dt);
    _curLook.z = THREE.MathUtils.damp(_curLook.z, _camGoalLook.z, lambda, dt);

    if (this.shakeIntensity > 0) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.lookAt(_curLook.x + sx, _curLook.y + sy, _curLook.z);
    } else {
      this.camera.lookAt(_curLook);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = this.mountEl.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }
}

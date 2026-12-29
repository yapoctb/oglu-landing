// Статическая 3D-витрина лендинга: общий WebGL-рендерер на вкладку,
// кадр копируется в 2D-canvas каждой карточки. Разборка/сборка — кодом,
// по тем же этапам и смещениям, что и в магазине.
import {
  AmbientLight, Box3, BufferAttribute, BufferGeometry, CanvasTexture, DirectionalLight, Group,
  MathUtils, Mesh, MeshStandardMaterial, OrthographicCamera, Quaternion, RepeatWrapping,
  Scene, Vector3, WebGLRenderer,
} from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const BASE = new URL('../models/', import.meta.url).href
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const cache = new Map()
let turn = Promise.resolve()
const ease = (perFrame, delta) => 1 - (1 - perFrame) ** (delta * 60)
const smooth = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const SPIN = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.12
const STAGES = { ring: 0, 'safety-pin': 0, lever: 1, body: 2, adapter: 3, 'striker-tube': 4, bolt: 5, grably: 6 }

function once(key, load) {
  if (!cache.has(key)) {
    const p = load()
    cache.set(key, p)
    p.catch(() => cache.delete(key))
  }
  return cache.get(key)
}

async function json(name) {
  const r = await fetch(`${BASE}${name}`)
  if (!r.ok) throw new Error(`${r.status} ${name}`)
  return r.json()
}

const manifest = () => once('manifest', () => json('manifest.json'))
const assemblies = () => once('assemblies', () => json('assemblies.json'))

function unpack(root) {
  let mesh
  root.updateMatrixWorld()
  root.traverse((node) => { if (node.isMesh) mesh = node })
  const shape = new BufferGeometry().setIndex(mesh.geometry.index)
  const vector = new Vector3()
  for (const name of ['position', 'normal']) {
    const source = mesh.geometry.attributes[name]
    const target = new Float32Array(source.count * 3)
    for (let i = 0; i < source.count; i++) {
      vector.fromBufferAttribute(source, i)
      if (name === 'position') vector.applyMatrix4(mesh.matrixWorld)
      vector.toArray(target, i * 3)
    }
    shape.setAttribute(name, new BufferAttribute(target, 3))
  }
  shape.computeBoundingBox()
  const pos = shape.attributes.position
  const { min } = shape.boundingBox
  const size = shape.boundingBox.getSize(new Vector3())
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - min.x) / (size.x || 1)
    uv[i * 2 + 1] = (pos.getZ(i) - min.z) / (size.z || 1)
  }
  shape.setAttribute('uv', new BufferAttribute(uv, 2))
  return shape
}

function geometry(partKey) {
  return once(partKey, async () => {
    const file = (await manifest())[partKey]
    if (!file) throw new Error(`Нет модели: ${partKey}`)
    // Одинаковые детали разных изделий загружаются и разбираются один раз.
    return once(`file:${file}`, async () => {
      const buffer = await (await fetch(`${BASE}parts/${file}`)).arrayBuffer()
      const parsed = turn.then(() => new Promise((r) => setTimeout(r, 0))).then(async () =>
        unpack((await loader.parseAsync(buffer, '')).scene))
      turn = parsed.catch(() => {})
      return parsed
    })
  })
}

let grain
function plasticTexture() {
  if (grain) return grain
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(128, 128)
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = 190 + Math.floor(Math.random() * 50)
    image.data[i + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  grain = new CanvasTexture(canvas)
  grain.wrapS = grain.wrapT = RepeatWrapping
  grain.repeat.set(4, 4)
  return grain
}

// --- Один общий WebGL-контекст ---------------------------------------------
const views = new Set()
let renderer = null, lost = false, frameId = 0, last = 0, width = 0, height = 0

function getRenderer() {
  if (renderer) return renderer
  renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0)
  renderer.setScissorTest(true)
  width = height = 0
  const own = renderer
  own.domElement.addEventListener('webglcontextlost', () => {
    lost = true
    setTimeout(() => {
      if (!lost || renderer !== own) return
      own.dispose(); renderer = null; lost = false
      views.forEach((v) => { v.dirty = true })
      wake()
    }, 3000)
  })
  own.domElement.addEventListener('webglcontextrestored', () => { lost = false })
  return renderer
}

function wake() { if (!frameId) frameId = requestAnimationFrame(frame) }
function frame(now) {
  frameId = 0
  const delta = Math.min((now - last) / 1000, 0.1)
  last = now
  if (lost) return
  let moving = false
  for (const view of views) {
    if (!view.ready || !view.visible) continue
    if (view.step) { view.step(delta); moving = true } else if (!view.dirty) continue
    try { draw(view) } catch (e) { console.warn('3D:', e.message); view.step = null }
    view.dirty = false
  }
  if (moving) wake()
}

function draw(view) {
  const { canvas, context } = view
  const w = canvas.width, h = canvas.height
  if (!w || !h) return
  const gl = getRenderer()
  if (w > width || h > height) {
    width = Math.max(w, width); height = Math.max(h, height)
    gl.setSize(width, height, false)
  }
  gl.setViewport(0, 0, w, h)
  gl.setScissor(0, 0, w, h)
  gl.render(view.scene, view.camera)
  if (gl.getContext().isContextLost()) return
  context.clearRect(0, 0, w, h)
  context.drawImage(gl.domElement, 0, height - h, w, h, 0, 0, w, h)
}

function resize(view) {
  const ratio = Math.min(devicePixelRatio || 1, 2)
  const { clientWidth, clientHeight } = view.canvas
  if (!clientWidth || !clientHeight) return
  const w = Math.round(clientWidth * ratio), h = Math.round(clientHeight * ratio)
  if (view.canvas.width !== w || view.canvas.height !== h) {
    view.canvas.width = w; view.canvas.height = h
  }
  const aspect = clientWidth / clientHeight
  const half = view.half * Math.max(1, view.fit / aspect)
  view.camera.left = -half * aspect
  view.camera.right = half * aspect
  view.camera.top = half
  view.camera.bottom = -half
  view.camera.updateProjectionMatrix()
  view.onresize?.()
  if (view.ready && view.visible && !lost) { try { draw(view) } catch (e) { console.warn('3D:', e.message) } }
}

function lights(scene, ambient, key, rim) {
  scene.add(new AmbientLight(0xffffff, ambient))
  const front = new DirectionalLight(0xffffff, key)
  front.position.set(4, 6, 5)
  const back = new DirectionalLight(0xa8c2ff, rim)
  back.position.set(-4, -2, -3)
  scene.add(front, back)
}

// Канвас карточки занимает всю площадь изделия, а модель смещается в рабочую
// область: между вертикальным названием слева и панелью цены снизу.
function centerInCard(view, camera, model, basePos) {
  camera.updateMatrixWorld()
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
  view.onresize = () => {
    const { clientWidth: w, clientHeight: h } = view.canvas
    if (!w || !h) return
    const spanX = (camera.right - camera.left) / camera.zoom
    const spanY = (camera.top - camera.bottom) / camera.zoom
    model.position.copy(basePos)
      .addScaledVector(right, spanX * 22 / w)
      .addScaledVector(up, spanY * 28 / h)
  }
  view.onresize()
}

// --- Сборка / разборка изделия ----------------------------------------------
async function buildAssembly(view, rawId, { hero = false, wide = false } = {}) {
  const id = rawId.toLowerCase()
  const parts = await assemblies()
  const list = parts[id]
  if (!list?.length) throw new Error(`Нет частей: ${id}`)
  const shapes = await Promise.all(list.map((part) =>
    geometry(`${({ 'ргд-5': 'rgd5', 'рг-42': 'rg42', 'вог-17': 'vog17', 'вог-25': 'vog25', 'пфм-1с': 'pfm1s' })[id]}/${part.file_name}`)))

  view.scene.clear()
  lights(view.scene, 1.7, 2.2, 1)
  view.half = 2.1
  view.fit = 0
  view.onresize = null
  const camera = view.camera = new OrthographicCamera(-2.1, 2.1, 2.1, -2.1, 0.1, 100)
  camera.position.set(6, 5, 6)
  camera.lookAt(0, 0, 0)
  const baseZoom = hero ? 0.85 : wide ? 1.05 : 0.95
  camera.zoom = baseZoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()

  const model = new Group(), axis = new Group(), spin = new Group(), tilt = new Group()
  tilt.rotation.x = -Math.PI / 2
  model.add(axis.add(spin.add(tilt)))
  view.scene.add(model)

  const meshes = list.map((part, i) => {
    const mesh = new Mesh(shapes[i], new MeshStandardMaterial({
      color: part.color_hex, metalness: 0.12, roughness: 0.78,
      bumpMap: plasticTexture(), bumpScale: 0.014, roughnessMap: plasticTexture(),
    }))
    mesh.userData = { key: part.part_key, explode: part.explode_offset || 0.24 }
    tilt.add(mesh)
    return mesh
  })

  const extent = (mesh) => mesh.geometry.boundingBox.getSize(new Vector3())
  const middle = (mesh) => mesh.geometry.boundingBox.getCenter(new Vector3())
  const whole = new Box3().setFromObject(tilt).getSize(new Vector3()).length() || 1
  const guide = meshes.find((m) => m.userData.key === 'guide-tube') || meshes[0]
  const guideSize = extent(guide)
  const guidePoint = middle(guide).applyQuaternion(tilt.quaternion)
  const longAxis = guideSize.x >= guideSize.y && guideSize.x >= guideSize.z ? 0 : (guideSize.y >= guideSize.z ? 1 : 2)
  const worldAxis = new Vector3().setComponent(longAxis, 1).applyQuaternion(tilt.quaternion).normalize()
  axis.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), worldAxis)
  if (hero) axis.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -MathUtils.degToRad(23.4)))
  axis.position.copy(guidePoint)
  tilt.position.copy(guidePoint).applyQuaternion(axis.quaternion.clone().invert()).negate()
  const scale = 1.35 / (guideSize.length() || 1)
  model.scale.setScalar(scale)
  model.position.copy(guidePoint).multiplyScalar(-scale)
  const basePos = model.position.clone()

  if (hero) {
    const focus = new Box3().setFromObject(model).getCenter(new Vector3())
    const look = focus.clone().add(new Vector3(0, -1.5, 0))
    camera.position.set(look.x + 6, look.y + 5, look.z + 6)
    camera.lookAt(look)
    model.position.x += 5.8
    camera.updateMatrixWorld()
    const base = model.position.clone()
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    view.onresize = () => {
      const half = camera.right / camera.zoom
      const { clientWidth } = view.canvas
      const place = Math.min(4.1, half * (1 - 2 * Math.min(190, clientWidth * 0.36) / clientWidth))
      model.position.copy(base).addScaledVector(right, place - 4.1)
    }
    view.onresize()
  } else if (!wide) {
    centerInCard(view, camera, model, basePos)
  }

  const down = new Vector3(0, 0, -1), sideA = new Vector3(1, 0, 0), sideB = new Vector3(0, 1, 0)
  const step = whole * 0.16
  for (const mesh of meshes) {
    const d = mesh.userData
    const tall = extent(mesh).z
    d.stage = STAGES[d.key] ?? -1
    d.height = tall
    d.direction = d.key === 'striker-tube' ? down.clone().negate()
      : d.key === 'ring' || d.key === 'safety-pin' ? sideB : d.key === 'lever' ? sideA : down
    d.side = d.key === 'adapter' ? sideA.clone().negate() : sideB.clone().negate()
    d.shift = step * (d.explode / 0.24)
    d.travel = { adapter: tall * 6, bolt: tall * 2, body: tall, 'striker-tube': tall, grably: tall + 1 }[d.key] ?? d.shift
  }

  let progress = view.exploded ? 1 : 0
  const target = new Vector3()
  view.step = (delta) => {
    if (!view.dragging) spin.rotation.y += SPIN * delta
    spin.rotation.y += view.turn
    view.turn = 0
    progress += ((view.exploded ? 1 : 0) - progress) * ease(0.06, delta)
    if (wide) { camera.zoom = 1.05 - 0.6 * progress; camera.updateProjectionMatrix() }
    const follow = ease(0.2, delta)
    for (const mesh of meshes) {
      const { key, stage, direction, travel, side, shift, height: tall } = mesh.userData
      if (stage < 0) continue
      const part = smooth(stage / 7, (stage + 1) / 7, progress)
      target.copy(direction).multiplyScalar(travel * part)
      if (id === 'пфм-1с' && key === 'ring') {
        target.copy(direction).multiplyScalar(shift * smooth(0.08, 1 / 7, progress))
        target.z += 30 * smooth(0, 0.08, progress)
      }
      if (id === 'пфм-1с' && key === 'striker-tube') target.copy(direction).multiplyScalar(travel * 2.5 * part)
      if (key === 'adapter') target.addScaledVector(side, tall * 2.4 * smooth(0.82, 1, progress))
      if (key === 'bolt') target.addScaledVector(side, tall * 1.5 * smooth(0.94, 1, progress))
      mesh.position.lerp(target, follow)
    }
  }
  resize(view)
  view.dirty = true
}

// Отдельная деталь и набор — как в магазине.
async function detail(view, { id, color, compact = false }) {
  const shape = await geometry(`details/${id.toLowerCase()}`)
  view.scene.clear()
  lights(view.scene, 1.9, 2.1, 1)
  view.half = 2
  view.fit = 0.95
  const camera = view.camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 100)
  camera.position.set(5, 4, 5)
  camera.lookAt(0, 0, 0)
  camera.zoom = compact ? 1.15 : 0.95
  camera.updateProjectionMatrix()
  const mesh = new Mesh(shape, new MeshStandardMaterial({ color: color || '#9aa3a8', metalness: 0.05, roughness: 0.92 }))
  const size = shape.boundingBox.getSize(new Vector3())
  mesh.scale.setScalar(2.6 / Math.max(size.x, size.y, size.z, 1))
  mesh.position.copy(shape.boundingBox.getCenter(new Vector3())).multiplyScalar(-mesh.scale.x)
  const tilt = new Group(), spin = new Group()
  tilt.rotation.x = -Math.PI / 2
  view.scene.add(spin.add(tilt.add(mesh)))
  if (!compact) centerInCard(view, camera, spin, spin.position.clone())
  view.step = (delta) => { spin.rotation.y += SPIN * 2 * delta + view.turn; view.turn = 0 }
  resize(view)
  view.dirty = true
}

async function kit(view, ids) {
  const known = ids.slice(0, 4)
  if (!known.length) throw new Error('В наборе нет изделий')
  const all = await Promise.all(known.map(async (id) => {
    const key = id.toLowerCase()
    const list = (await assemblies())[key]
    return Promise.all(list.map((part) =>
      geometry(`${({ 'ргд-5': 'rgd5', 'рг-42': 'rg42', 'вог-17': 'vog17', 'вог-25': 'vog25', 'пфм-1с': 'pfm1s' })[key]}/${part.file_name}`)
        .then((g) => ({ g, color: part.color_hex || '#9aa3a8' }))))
  }))
  view.scene.clear()
  lights(view.scene, 2, 2, 0.9)
  view.half = 2.6
  view.fit = 0.85
  const camera = view.camera = new OrthographicCamera(-2.6, 2.6, 2.6, -2.6, 0.1, 100)
  camera.position.set(7, 5, 7)
  camera.lookAt(0, 0, 0)
  camera.zoom = 0.95
  camera.updateProjectionMatrix()
  const root = new Group()
  view.scene.add(root)
  all.forEach((parts, index) => {
    const body = new Group()
    for (const part of parts) body.add(new Mesh(part.g, new MeshStandardMaterial({ color: part.color, metalness: 0.05, roughness: 0.92 })))
    const box = new Box3().setFromObject(body)
    body.position.sub(box.getCenter(new Vector3()))
    const holder = new Group().add(body)
    holder.rotation.x = -Math.PI / 2
    holder.scale.setScalar(1.6 / Math.max(box.getSize(new Vector3()).x, box.getSize(new Vector3()).y, box.getSize(new Vector3()).z, 1))
    holder.position.set(index % 2 ? 0.9 : -0.9, index < 2 ? 0.9 : -0.9, 0)
    root.add(holder)
  })
  centerInCard(view, camera, root, root.position.clone())
  view.step = null
  resize(view)
  view.dirty = true
}

function attachDrag(view) {
  let x = 0, active = false
  const canvas = view.canvas
  canvas.addEventListener('pointerdown', (e) => {
    active = true; x = e.clientX; view.dragging = true
    canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging')
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!active) return
    view.turn += (e.clientX - x) * 0.009
    x = e.clientX
    view.dirty = true; wake()
  })
  const stop = () => { active = false; view.dragging = false; canvas.classList.remove('dragging') }
  canvas.addEventListener('pointerup', stop)
  canvas.addEventListener('pointercancel', stop)
}

export function show(canvas, spec, { hero = false, wide = false, onstate = () => {} } = {}) {
  let view = views.has(canvas) ? canvas._view : null
  if (!view) {
    try { getRenderer() } catch (e) { onstate('failed'); return null }
    view = {
      canvas, context: canvas.getContext('2d'), scene: new Scene(), camera: null,
      half: 2.1, fit: 0, ready: false, visible: true, dirty: true,
      exploded: false, dragging: false, turn: 0, id: null,
    }
    canvas._view = view
    views.add(view)
    new ResizeObserver(() => { if (view.ready) resize(view) }).observe(canvas)
    new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) { view.visible = true; view.dirty = true; wake() }
    }, { rootMargin: '200px' }).observe(canvas)
    attachDrag(view)
  }
  view.spec = spec
  view.id = typeof spec === 'string' ? spec : spec.id
  view.ready = false
  view.step = null
  const task = typeof spec === 'string' ? buildAssembly(view, spec, { hero, wide })
    : spec.kind === 'detail' ? detail(view, { ...spec, compact: canvas.classList.contains('composition-model') })
    : spec.kind === 'kit' ? kit(view, spec.ids)
    : buildAssembly(view, spec.id, { hero, wide })
  task.then(() => {
    view.ready = true
    onstate('ready')
    wake()
  }).catch((e) => {
    console.warn('3D:', e.message)
    onstate('failed')
  })
  return {
    setExploded(value) { view.exploded = value; view.dirty = true; wake() },
    toggle() { this.setExploded(!view.exploded); return view.exploded },
    isExploded() { return view.exploded },
    reset() {
      this.setExploded(false)
      if (view.step) show(view.canvas, view.spec || view.id, { hero, wide, onstate: () => {} })
    },
  }
}

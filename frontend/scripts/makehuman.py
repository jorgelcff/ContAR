"""
Prepares MakeHuman's body for ContAR's character maker. Run by hand, once, when
something is added:

  python3 -I scripts/makehuman.py <mpfb data> <humanforge assets/human> <valid.json> <out> <hair>

What goes in is data only, all of it CC0: the mesh, its measures ("targets") and
rig from github.com/makehumancommunity/mpfb2 (src/mpfb/data), and the clothes,
eyes and skins, already joined to that mesh, from github.com/abdulrehman043/humanforge
(assets/human). None of their code is run or copied: MPFB's is GPL.

<valid.json> is the head that hair, beards and marks were drawn for: { eyes, P, U,
I }, its vertices in the world, their place in its picture, and its triangles.
<hair> is what scripts/hairFromValid.mjs wrote.

What comes out (public/characters/human) is read by src/utils/humanPack.js:
  body.bin          mesh, bones, face, eyes, teeth, the measures of a face
  age-<name>.bin    the body at four ages, by outline, origin, weight and height
  wear-<id>.bin     one garment, and <id>-<n>.webp the light and shade of its cloth
  hair-<id>.bin     hair of a VALID character (MIT), and hair-<id>.webp
  skin-<id>.webp    skins with the body and the hair painted out: only face,
                    hands and feet keep any drawing, for everyone
"""
import gzip, io, json, os, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

D, H, VALID, OUT = [a.rstrip('/') + ('/' if i != 2 else '') for i, a in enumerate(sys.argv[1:5])]
os.makedirs(OUT, exist_ok=True)
MAN = json.load(open(H + 'manifest.json'))
N = MAN['vertexCount']
BODY = 13380
PROXY = {p['id']: p for p in MAN['proxies']}


def base():
    out = np.zeros((N, 3)); k = 0
    for line in open(D + '3dobjs/base.obj'):
        if line.startswith('v ') and k < N:
            out[k] = [float(x) for x in line.split()[1:4]]; k += 1
    return out


BASE = base()


def target(path):
    rows = [l.split() for l in gzip.open(f'{D}targets/{path}.target.gz', 'rt') if l.strip() and l[0] != '#']
    a = np.array(rows, float).reshape(-1, 4); d = np.zeros((N, 3)); i = a[:, 0].astype(int); ok = i < N
    d[i[ok]] = a[ok, 1:4]
    return d


def glb(path):
    b = gzip.open(path).read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); start = 28 + n
    kinds = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}

    def read(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = kinds[a['componentType']]
        c = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; z = np.dtype(t).itemsize
        r = np.ndarray((a['count'], c), t, b, start + v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', z * c), z)).copy()
        return r.astype(float) / {'u1': 255, '<u2': 65535, 'i1': 127, '<i2': 32767}[t] if a.get('normalized') else r
    p = j['meshes'][0]['primitives'][0]
    return {k: read(v) for k, v in p['attributes'].items()}, read(p['indices']).ravel()


class Pack:
    """Typed lists one after the other, with a table of what is where. Whole
    numbers are kept as steps from one to the next, high and low bytes apart:
    a quarter smaller once zipped."""

    def __init__(self): self.table = {}; self.blob = bytearray(); self.more = {}

    def add(self, name, a, step=None):
        a = np.asarray(a); wide = a.shape[1] if a.ndim > 1 else 1
        if step: a = np.clip(np.round(a / step), -32767, 32767)
        q = a.reshape(-1, wide).astype(np.int64)
        d = np.diff(q, axis=0, prepend=0).T.ravel() & 0xffff
        self.table[name] = dict(at=len(self.blob), n=len(q), wide=wide, **(dict(step=step) if step else {}), **(dict(sign=1) if (q < 0).any() else {}))
        self.blob += (d & 255).astype('u1').tobytes() + (d >> 8).astype('u1').tobytes()

    def sparse(self, name, d, step):
        q = np.round(d / step).astype(int); i = np.nonzero(np.abs(q).max(1))[0]
        self.add(name + '.i', i); self.add(name, q[i] if len(i) else np.zeros((0, 3), int)); self.table[name]['step'] = step

    def save(self, name):
        head = json.dumps(dict(table=self.table, **self.more), separators=(',', ':')).encode()
        raw = struct.pack('<I', len(head)) + head + bytes(self.blob)
        b = gzip.compress(raw, 9, mtime=0); open(f'{OUT}{name}.bin', 'wb').write(b); print(f'{name:22}', len(b) // 1024, 'KB')


# ---- which vertices are needed: the body, and what bones and clothes are placed by
AGES = ('baby', 'child', 'young', 'old')
ORIGINS = ('african', 'asian', 'caucasian')
WORN = {
    # id: (suit it comes in, [(which of its parts, from the biggest; dye)], cut)
    'tshirt': ('male_casualsuit04', [([1], 'top')], None),
    'longsleeve': ('male_casualsuit02', [([0], 'top')], None),
    'shirt': ('male_casualsuit03', [([0], 'top')], None),
    'shortshirt': ('male_casualsuit03', [([0], 'top')], ('arm', 0.62)),
    'jacket': ('male_casualsuit05', [([0, 2], 'top'), ([3], 'inner')], None),
    'overalls': ('male_worksuit01', [([0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'trousers'), ([1], 'top')], None),
    'tunic': ('jalabiya01', [([0, 1, 2], 'top')], None),
    'trousers': ('male_casualsuit06', [([1], 'trousers')], None),
    'cropped': ('male_casualsuit06', [([1], 'trousers')], ('leg', 1.12)),
    'sneakers': ('shoes05', [(None, 'shoes')], None),
}
FACE = {k: v for k, v in dict(eyes='high-poly', lashes='eyelashes01', teeth='teeth_base', tongue='tongue01').items()}
BROWS = ['eyebrow001', 'eyebrow004', 'eyebrow006', 'eyebrow009']
loaded = {i: glb(H + PROXY[i]['file']) for i in {w[0] for w in WORN.values()} | set(FACE.values()) | set(BROWS)}
need = np.zeros(N, bool); need[:BODY] = True
for b in MAN['bones']: need[b['head']] = need[b['tail']] = True
need[MAN['groundVerts']] = True
for i, (A, _) in loaded.items():
    need[A['_REFS'].astype(int)] = True
    for a, b, _d in PROXY[i]['scale']: need[[a, b]] = True
KEPT = np.nonzero(need)[0]; NEW = np.full(N, -1); NEW[KEPT] = np.arange(len(KEPT))

# ---- four ages
young = {}
for age in AGES:
    p = Pack()
    for sex in ('female', 'male'):
        u = {w: target(f'macrodetails/universal-{sex}-{age}-averagemuscle-{w}') for w in ('minweight', 'averageweight', 'maxweight')}
        for o in ORIGINS:
            whole = BASE + target(f'macrodetails/{o}-{sex}-{age}') + u['averageweight']
            if age == 'young': young[sex, o] = whole
            p.add(f'{sex}.{o}', whole[KEPT] * .1, .0001)
        for w in ('minweight', 'maxweight'): p.add(f'{sex}.{w}', (u[w] - u['averageweight'])[KEPT] * .1, .0001)
        for h in ('minheight', 'maxheight'): p.add(f'{sex}.{h}', target(f'macrodetails/height/{sex}-{age}-averagemuscle-averageweight-{h}')[KEPT] * .1, .0002)
    p.save('age-' + age)
MID = np.mean(list(young.values()), 0) * .1  # an adult between all of them: what is measured once is measured here


def placed(proxy, points=MID):
    A, I = loaded[proxy]; R = A['_REFS'].astype(int); W = A['_REFW'].astype(float)
    s = np.array([abs(points[a, k] - points[b, k]) / d for k, (a, b, d) in enumerate(PROXY[proxy]['scale'])])
    return (points[R] * W[:, :, None]).sum(1) + A['_OFFS'] * s


# ---- the body
core = Pack()
A, I = glb(H + 'body.glb.gz')
mh = A['_MH'].ravel().astype(int); uv = A['TEXCOORD_0'].astype(float)
I_BODY = I.reshape(-1, 3)
core.add('body.of', NEW[mh]); core.add('body.uv', uv, 1 / 32000); core.add('body.index', I)


def held(p, name, joints, weights):
    w = weights / np.maximum(weights.sum(1, keepdims=True), 1e-6)
    p.add(name + '.joints', joints); p.add(name + '.weights', w, 1 / 255)


held(core, 'body', A['JOINTS_0'], A['WEIGHTS_0'].astype(float))
core.add('ground', NEW[MAN['groundVerts']])
bones = [dict(name=b['name'].split(':')[-1], parent=b['parent'], head=NEW[b['head']].tolist(), tail=NEW[b['tail']].tolist()) for b in MAN['bones']]

# Where each spot of this head is on a VALID head, in that head's picture: hair,
# beards, lines and marks were drawn there (utils/avatarMaker.js, skinMarks.js),
# and land on this one through it.
valid = json.load(open(VALID)); VP = np.array(valid['P']).reshape(-1, 3); VU = np.array(valid['U']).reshape(-1, 2); VI = np.array(valid['I']).reshape(-1, 3)
VP = VP - np.mean([valid['eyes'][k] for k in ('LeftEye', 'RightEye')], 0)
eyes = placed('high-poly'); left = eyes[eyes[:, 0] > 0]; mid = (left.min(0) + left.max(0)) / 2 * [0, 1, 1]
q = MID[mh] - mid
# Down the middle, the same features at both: crown, brow, tip and foot of the nose, lips, chin, under it.
rise = np.array([[-.17, -.17], [-.108, -.111], [-.09, -.098], [-.078, -.079], [-.066, -.066], [-.057, -.057], [-.046, -.047], [-.034, -.036], [0, 0], [.02, .022], [.051, .053], [.103, .115]])
fit = np.column_stack([q[:, 0] * 1.05, np.interp(q[:, 1], rise[:, 0], rise[:, 1]), q[:, 2] + .007])
inside = (VU[:, 0] < .09) & (VU[:, 1] < .09) | (VU[:, 0] > .66) | (VU[:, 0] < .092) & (VU[:, 1] > .392)
usable = ~inside & (VP[:, 1] > -.2) & (np.abs(VP[:, 0]) < .11) & (VU[:, 1] < .56)
T = VI[usable[VI].all(1)]; T = T[np.ptp(VU[T][:, :, 0], axis=1) < .1]
grid = np.array([[a, b, 6 - a - b] for a in range(7) for b in range(7 - a)]) / 6
near = np.einsum('gk,tkc->tgc', grid, VP[T]).reshape(-1, 3); near_uv = np.einsum('gk,tkc->tgc', grid, VU[T]).reshape(-1, 2)
far, at = cKDTree(near).query(fit)
face = near_uv[at]
ears = np.zeros(len(uv), bool)
for v in (.372, .655): ears |= ((uv[:, 0] - .852) / .036) ** 2 + ((uv[:, 1] - v) / .05) ** 2 < 1
off = (q[:, 1] < -.17) | (np.abs(q[:, 0]) > .1)
lips = cKDTree(q[(np.abs(q[:, 0]) < .03) & (q[:, 1] > -.09) & (q[:, 1] < -.04)][:, :2])
front = np.array([q[(np.hypot(q[:, 0] - x, q[:, 1] - y) < .006), 2].max(initial=-9) for x, y in q[:, :2]])
within = (np.abs(q[:, 0]) < .04) & (q[:, 1] > -.095) & (q[:, 1] < .02) & (q[:, 2] < front - .009) & (q[:, 2] > -.06)
lining = (np.abs(q[:, 0]) < .034) & (q[:, 1] > -.095) & (q[:, 1] < -.046) & (q[:, 2] < front - .009) & (q[:, 2] > -.11)
sockets = (np.abs(np.abs(q[:, 0]) - .029) < .02) & (np.abs(q[:, 1]) < .02) & (q[:, 2] < -.004) & (np.abs(q[:, 0]) < .05)
face[off | within | sockets] = [.99, .99]; face[lining] = [.95, .99]; face[ears] = [.046, .5]
core.add('body.face', face, 1 / 32000)
# Where hair starts, as metres above (or, below 0, under) a line drawn around the
# head: forehead, temple, before and over the ear, behind it, nape. Taken from
# the other head's picture it came out ragged, this mesh having large triangles.
angle = np.degrees(np.abs(np.arctan2(q[:, 0], q[:, 2] + .075)))
line = np.interp(angle, [0, 30, 52, 66, 78, 90, 104, 118, 132, 150, 180], [.056, .057, .050, .026, -.004, .006, .010, -.016, -.044, -.060, -.066])
scalp = np.clip(q[:, 1] - line, -.05, .05); scalp[ears | within | sockets] = -.05
core.add('body.scalp', scalp, .00001)
core.add('body.place', MID[mh], .0001)

# Lips and lids by sound and blink, from its expressions. The lower-lip one shows
# all of the gum as it comes, so it goes a fifth of the way.
SHAPES = {'eye-left-closure': ['eyeBlinkLeft'], 'eye-right-closure': ['eyeBlinkRight'], 'mouth-open': ['jawOpen'], 'mouth-corner-puller': ['mouthSmileLeft', 'mouthSmileRight'],
          'mouth-depression-retraction': ['mouthLowerDownLeft', 'mouthLowerDownRight'], 'mouth-elevation': ['mouthUpperUpLeft', 'mouthUpperUpRight'], 'mouth-compression': ['mouthPressLeft', 'mouthPressRight'],
          'mouth-pursing': ['mouthPucker'], 'mouth-protusion': ['mouthFunnel'], 'mouth-retraction': ['mouthStretchLeft', 'mouthStretchRight'], 'mouth-parling': ['mouthRollLower', 'mouthRollUpper'],
          # And those of a feeling (src/utils/faceMood.js). One side each, as they come.
          'mouth-depression': ['mouthFrownLeft', 'mouthFrownRight'],
          **{f'{unit.format(side)}': [name + side.capitalize()] for side in ('left', 'right') for unit, name in (
              ('eyebrows-{}-down', 'browDown'), ('eyebrows-{}-inner-up', 'browInnerUp'), ('eyebrows-{}-extern-up', 'browOuterUp'),
              ('eye-{}-opened-up', 'eyeWide'), ('eye-{}-slit', 'eyeSquint'), ('nose-{}-elevation', 'noseSneer'))}}
LESS = {'mouth-depression-retraction': .2, 'mouth-elevation': .55, 'mouth-retraction': .55, 'mouth-parling': .5}
for unit in SHAPES:
    d = np.mean([target(f'expression/units/{o}/{unit}') for o in ORIGINS], 0) * .1 * LESS.get(unit, 1)
    core.sparse('unit.' + unit, d[KEPT], .00005)
drop = (target('expression/units/caucasian/mouth-open') * .1)[14992:15060]; drop = drop[drop[:, 1] < np.percentile(drop[:, 1], 30)].mean(0)

both = lambda part, name: [f'{part}/l-{name}', f'{part}/r-{name}']
pair = lambda path, a='decr', b='incr': (f'{path}-{a}', f'{path}-{b}')
side = lambda part, name, a='decr', b='incr': (both(part, f'{name}-{a}'), both(part, f'{name}-{b}'))
MEASURES = {
    'eyes': side('eyes', 'eye-scale'), 'eyesApart': side('eyes', 'eye-trans', 'in', 'out'), 'eyesOpen': side('eyes', 'eye-height2'),
    'eyesTilt': side('eyes', 'eye-corner2', 'down', 'up'), 'eyesFold': side('eyes', 'eye-epicanthus', 'out', 'in'), 'lid': side('eyes', 'eye-eyefold', 'up', 'down'),
    'browsHigh': pair('eyebrows/eyebrows-trans', 'down', 'up'), 'browsTilt': pair('eyebrows/eyebrows-angle', 'down', 'up'),
    'noseWide': pair('nose/nose-scale-horiz'), 'noseLong': pair('nose/nose-scale-vert'), 'noseOut': pair('nose/nose-scale-depth'), 'noseHump': pair('nose/nose-hump'),
    'noseTip': pair('nose/nose-point', 'down', 'up'), 'noseRound': pair('nose/nose-point-width'), 'nostrils': pair('nose/nose-flaring'),
    'mouthWide': pair('mouth/mouth-scale-horiz'), 'lipsUp': pair('mouth/mouth-upperlip-volume'), 'lipsLow': pair('mouth/mouth-lowerlip-volume'), 'lipsHighUp': pair('mouth/mouth-upperlip-height'), 'lipsHighLow': pair('mouth/mouth-lowerlip-height'),
    'smile': pair('mouth/mouth-angles', 'down', 'up'), 'cheeks': side('cheek', 'cheek-volume'), 'cheekbones': side('cheek', 'cheek-bones'),
    'jaw': pair('chin/chin-width'), 'chin': pair('chin/chin-height'), 'chinOut': pair('chin/chin-prominent'), 'jawDrop': pair('chin/chin-jaw-drop'),
    'headWide': pair('head/head-scale-horiz'), 'headFat': pair('head/head-fat'), 'forehead': pair('forehead/forehead-scale-vert'), 'ears': side('ears', 'ear-scale'), 'earsOut': side('ears', 'ear-wing'),
    'oval': (None, 'head/head-oval'), 'round': (None, 'head/head-round'), 'square': (None, 'head/head-square'), 'long': (None, 'head/head-rectangular'), 'heart': (None, 'head/head-invertedtriangular'), 'diamond': (None, 'head/head-diamond'), 'young': ('head/head-age-incr', 'head/head-age-decr'),
    'uneven': (['asym/asym-jaw-1-l', 'asym/asym-mouth-1-l', 'asym/asym-eye-2-l', 'asym/asym-cheek-1-l'], ['asym/asym-jaw-1-r', 'asym/asym-mouth-1-r', 'asym/asym-eye-2-r', 'asym/asym-cheek-1-r']),
    'shoulders': pair('torso/measure-shoulder-dist'), 'chest': pair('torso/torso-vshape'),
}
for name, ends in MEASURES.items():
    for end, paths in zip('-+', ends):
        if paths: core.sparse(f'measure.{name}{end}', sum(target(p) for p in ([paths] if isinstance(paths, str) else paths))[KEPT] * .1, .00005)


def put(p, name, proxy, take=None):
    """A piece placed by three vertices of the body each spot, whatever its shape."""
    A, I = loaded[proxy]; use = np.arange(len(A['_REFS'])) if take is None else np.nonzero(take)[0]
    new = np.full(len(A['_REFS']), -1); new[use] = np.arange(len(use)); t = new[I.reshape(-1, 3)]; t = t[(t >= 0).all(1)]
    refs, shares, off = A['_REFS'].astype(int)[use].copy(), A['_REFW'].astype(float)[use].copy(), A['_OFFS'][use].astype(float).copy()
    # Some hang from three vertices far off to one side: on another body those
    # spots flew away as spikes. They go with the nearest vertex instead.
    wild = np.nonzero(np.abs(shares).max(1) > 2.2)[0]
    if len(wild):
        spot = placed(proxy)[use][wild]; by = cKDTree(MID[:BODY]).query(spot)[1]
        s = np.array([abs(MID[a, k] - MID[b, k]) / d for k, (a, b, d) in enumerate(PROXY[proxy]['scale'])])
        refs[wild] = by[:, None]; shares[wild] = [1, 0, 0]; off[wild] = (spot - MID[by]) / s
    p.add(name + '.refs', NEW[refs]); p.add(name + '.shares', shares, 1 / 8192); p.add(name + '.off', off, .00001 * 5)
    p.add(name + '.uv', A['TEXCOORD_0'].astype(float)[use], 1 / 16000); p.add(name + '.index', t.ravel())
    held(p, name, A['_JOINTS'][use], A['_WEIGHTS'].astype(float)[use])
    return [[int(NEW[a]), int(NEW[b]), d] for a, b, d in PROXY[proxy]['scale']]


# The clear shell over the eye is a circle of its own in the picture, with nothing drawn in it.
sight = np.asarray(Image.open(H + 'eyes/brownlight.webp').convert('RGBA'))[..., 3]
at = (loaded['high-poly'][0]['TEXCOORD_0'].astype(float) * 511).astype(int)
scales = {k: put(core, k, v, sight[at[:, 1], at[:, 0]] > 128 if k == 'eyes' else None) for k, v in FACE.items()}
for k in BROWS: scales[k] = put(core, k, k)
core.more = dict(bones=bones, scales=scales, shapes=SHAPES, drop=drop.round(5).tolist(), brows=BROWS, count=len(KEPT))
core.save('body')


def webp(im, name, quality=82):
    im.save(f'{OUT}{name}.webp', 'WEBP', quality=quality, method=6); print(f'{name:22}', os.path.getsize(f'{OUT}{name}.webp') // 1024, 'KB')


for name, f in dict(lashes='textures/eyelashes-eyelashes01.webp', teeth='textures/teeth-teeth_base.webp', tongue='textures/tongue-tongue01.webp', **{b: f'textures/eyebrows-{b}.webp' for b in BROWS}).items():
    im = Image.open(H + f); im.thumbnail((512, 512) if 'brow' in name else (256, 256))
    if im.mode == 'RGBA' and name != 'teeth':  # hairs are coloured later: only their shape is kept
        im = Image.merge('RGBA', [Image.new('L', im.size, 235)] * 3 + [im.split()[3]])
    webp(im, name)
eye = np.asarray(Image.open(H + 'eyes/brownlight.webp').convert('RGB')).astype(np.float32)
iris = nd.gaussian_filter(((eye.max(2) - eye.min(2)) > 45).astype('f4'), 2)[..., None]
webp(Image.fromarray(np.clip(eye * (1 - iris) + eye * iris * [.5, .42, .4], 0, 255).astype('u1')).resize((256, 256), Image.LANCZOS), 'eye')

# ---- clothes
bone_of = [b['name'] for b in bones]
joint = {b['name']: MID[MAN['bones'][i]['head']].mean(0) for i, b in enumerate(bones)}


def along(points, limb):
    """How far down a limb: 0 at its start, 1 at the elbow or knee, 2 at the wrist or ankle."""
    names = ('Arm', 'ForeArm', 'Hand') if limb == 'arm' else ('UpLeg', 'Leg', 'Foot')
    out = np.full(len(points), -1.)
    for s, sign in (('Left', 1), ('Right', -1)):
        a, b, c = (joint[s + n] for n in names); mine = points[:, 0] * sign > 0
        t1 = (points - a) @ (b - a) / ((b - a) @ (b - a)); t2 = (points - b) @ (c - b) / ((c - b) @ (c - b))
        out[mine] = np.where(t2 > 0, 1 + t2, np.minimum(t1, 1))[mine]
    if limb == 'arm': out[np.abs(points[:, 0]) < abs(joint['LeftArm'][0]) * .95] = -1
    return out


for wid, (proxy, pieces, cut) in WORN.items():
    p = Pack(); A, I = loaded[proxy]; P = placed(proxy); key = np.unique(np.round(P, 4), axis=0, return_inverse=True)[1].ravel(); t = I.reshape(-1, 3); k = key[t]
    c = connected_components(coo_matrix((np.ones(len(k) * 2), (np.r_[k[:, 0], k[:, 1]], np.r_[k[:, 1], k[:, 2]])), shape=(key.max() + 1,) * 2), False)[1][key]
    ids, n = np.unique(c, return_counts=True); order = ids[np.argsort(-n, kind='stable')]; rank = {x: r for r, x in enumerate(order)}; r = np.array([rank[x] for x in c])
    hidden = np.zeros(N, bool)
    for a, b in PROXY[proxy].get('deleteVerts') or []: hidden[a:b + 1] = True
    hidden[BODY:] = False
    mine = np.zeros(len(P), bool); info = []
    source = Image.open(H + PROXY[proxy]['texture']).convert('RGB')
    for n_piece, (which, dye) in enumerate(pieces):
        take = np.ones(len(P), bool) if which is None else np.isin(r, which)
        if cut: take &= along(P, cut[0]) < cut[1]
        mine |= take; name = f'p{n_piece}'; scale = put(p, name, proxy, take)
        # Only its own part of the picture, larger, and in light and shade: the colour is chosen.
        u = A['TEXCOORD_0'].astype(float)[take]
        tiled = PROXY[proxy]['texture'].split('/')[-1].startswith('fabric')
        picture = np.asarray(source).astype(np.float32)
        lum = picture @ [.3, .59, .11]
        if tiled: lo, hi = np.zeros(2), np.ones(2)
        else: lo, hi = np.clip(u.min(0) - .006, 0, 1), np.clip(u.max(0) + .006, 0, 1)
        p.table[name + '.uv']['from'] = lo.round(5).tolist(); p.table[name + '.uv']['size'] = (hi - lo).round(5).tolist()
        size = lum.shape[0]; x0, y0, x1, y1 = [int(round(z * size)) for z in (*lo, *hi)]
        used = Image.new('L', (size, size))
        draw = ImageDraw.Draw(used); T2 = t[take[t].all(1)]
        for f in T2: draw.polygon([tuple(A['TEXCOORD_0'][i].astype(float) * size) for i in f], fill=255)
        used = np.asarray(used) > 0
        if not tiled:
            w = nd.gaussian_filter(used.astype('f4'), 14) + 1e-4; wide = nd.gaussian_filter(lum * used, 14) / w
            # Stripes, a maker's mark and orange piping were printed on these: only the broad shade stays.
            blur = dict(male_casualsuit03=7, male_casualsuit04=40, male_casualsuit02=40).get(proxy, 0) if dye == 'top' else 0
            if blur: lum = nd.gaussian_filter(lum * used, blur) / (nd.gaussian_filter(used.astype('f4'), blur) + 1e-4)
            fill = nd.distance_transform_edt(~used, return_distances=False, return_indices=True); lum = lum[tuple(fill)]
            mean = lum[used].mean()
            lum = np.clip(208 * (np.maximum(lum, 1) / mean) ** (.6 if dye != 'shoes' else 1), 60, 255)
        else: lum = np.clip(lum / lum.mean() * 225, 0, 255)
        if dye == 'shoes': im = Image.fromarray(np.asarray(source)[y0:y1, x0:x1])
        else: im = Image.fromarray(lum[y0:y1, x0:x1].astype('u1')).convert('RGB')
        webp(im.resize((512, 512) if not tiled else (256, 256), Image.LANCZOS), f'{wid}-{n_piece}', 78)
        info.append(dict(dye=dye, scale=scale, tiled=tiled))
    # Skin that this garment covers: of a whole suit, what is nearest to the parts taken.
    h = np.nonzero(hidden)[0]; own = cKDTree(P[mine]).query(MID[h])[0]; other = cKDTree(P[~mine]).query(MID[h])[0] if (~mine).any() else np.full(len(h), 9.)
    h = h[own <= other + 1e-4]
    if cut: h = h[along(MID[h], cut[0]) < cut[1] - .08]
    # A lone vertex left among covered ones came through the cloth as a speck.
    cover = np.zeros(N, bool); cover[h] = True; near_to = mh[I_BODY]
    for _ in range(2):
        count = np.zeros(N); total = np.zeros(N)
        for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)): np.add.at(count, near_to[:, a], cover[near_to[:, b]]); np.add.at(total, near_to[:, a], 1)
        cover |= count > total * .7
    h = np.nonzero(cover)[0]
    p.add('hides', h); p.more = dict(pieces=info); p.save('wear-' + wid)

# ---- skins
SKINS = {f'{o}-{s}': f'young_{f}_2k' for o, s, f in [('african', 'curved', 'african_female'), ('african', 'straight', 'african_male'), ('asian', 'curved', 'asian_female'), ('asian', 'straight', 'asian_male'), ('caucasian', 'curved', 'caucasian_female2'), ('caucasian', 'straight', 'caucasian_male2')]}
SKINS.update({f'{o}-old': f'old_{o}_{s}_2k' for o, s in [('african', 'male'), ('asian', 'female'), ('caucasian', 'female')]})
src = np.asarray(Image.open(H + 'skins/young_african_male_2k.webp').convert('RGB')).astype(np.float32); size = src.shape[0]
y, x = np.mgrid[:size, :size] / size
hair = (nd.gaussian_filter(src.mean(2), 6) < 44) & (x > .635) & (x < .9) & (y > .15) & (y < .86)
hair = nd.binary_closing(nd.binary_opening(hair, iterations=6), iterations=14); lab, n = nd.label(hair); s = nd.sum(hair, lab, range(1, n + 1))
hair = nd.binary_fill_holes(np.isin(lab, [i + 1 for i in range(n) if s[i] > 40000]))
for sid, f in SKINS.items():
    im = Image.open(H + f'skins/{f}.webp').convert('RGB'); a = np.asarray(im).astype(np.float32)
    head = (x > .63) & (y > .17) & (y < .86); drawn = nd.gaussian_filter((head | (y > .78)).astype('f4'), 8)[..., None]
    cheek = np.median(a[int(.45 * size):int(.58 * size), int(.78 * size):int(.8 * size)].reshape(-1, 3), 0)
    limb = a[(y > .8) & (a.sum(2) > 60)]; limb = np.median(limb.reshape(-1, 3), 0)
    # Hands and feet were photographed darker or lighter than the face.
    b = np.where((y > .78)[..., None] & ~head[..., None], a * (cheek / limb), a)
    b = b * drawn + cheek * (1 - drawn)
    grown = nd.gaussian_filter(nd.binary_dilation(hair, iterations=26).astype('f4'), 14)[..., None]
    grain = a - np.asarray(im.filter(ImageFilter.GaussianBlur(6))).astype(np.float32)
    b = b * (1 - grown) + (cheek + grain * .15) * grown
    # One tone for all, so that the one chosen is all there is to put on it.
    # Mostly by light and shade: channel by channel, a dark skin turned blue and yellow.
    b = b * .6 + np.asarray(Image.fromarray(np.clip(b, 0, 255).astype('u1')).filter(ImageFilter.GaussianBlur(5))).astype(np.float32) * .4
    part = np.maximum(b, 1) / cheek; shade = (np.maximum(b, 1) @ [.3, .59, .11] / (cheek @ [.3, .59, .11]))[..., None]
    b = np.clip(np.clip(.7 * shade + .3 * np.clip(part, .4 * shade, 1.7 * shade), .15, 1.4) ** .9 * [176, 140, 118], 0, 255)
    webp(Image.fromarray(b.astype('u1')).resize((1024, 1024), Image.LANCZOS), 'skin-' + sid, 80)
# ---- hair taken off the VALID characters
for f in sorted(x for x in os.listdir(sys.argv[5]) if x.endswith('.json')):
    hid = f[:-5]; hair_ = json.load(open(f'{sys.argv[5]}/{f}')); u = np.array(hair_['uv']).reshape(-1, 2)
    im = np.asarray(Image.open(f'{sys.argv[5]}/{hid}.png').convert('RGBA')).astype(np.float32); alpha = im[..., 3]; lum = im[..., :3] @ [.3, .59, .11]
    lo, hi = np.clip(u.min(0) - .004, 0, 1), np.clip(u.max(0) + .004, 0, 1)
    p = Pack(); p.add('place', np.array(hair_['places']).reshape(-1, 3), .00002); p.add('lift', np.array(hair_['lift']), .00002); p.add('uv', (u - lo) / (hi - lo), 1 / 30000); p.add('index', hair_['index'])
    p.more = dict(painted=hair_['painted']); p.save('hair-' + hid)
    solid = drawn = alpha > 100
    if hair_['painted']:
        # Its edge came out in steps, with slivers before the ear that were patches on another cheek: rounded off,
        # but not along the seams of the picture, where hair goes on past the edge.
        cover = Image.new('1', solid.shape[::-1]); draw = ImageDraw.Draw(cover)
        for t in np.array(hair_['index']).reshape(-1, 3): draw.polygon([tuple(q) for q in u[t] * 1024], fill=1)
        near = nd.distance_transform_edt(~np.asarray(cover), return_distances=False, return_indices=True)
        wide = np.pad(solid[tuple(near)], 40, mode='edge'); R = 13
        grow = lambda m: nd.distance_transform_edt(~m) <= R
        solid = (~grow(~grow(grow(~grow(~wide)))))[40:-40, 40:-40]
    if hair_['painted']: lum = lum[tuple(nd.distance_transform_edt(~drawn, return_distances=False, return_indices=True))]
    # Painted nearly black with bright streaks: at full strength, fair hair came out striped.
    lum = np.clip(190 * (np.maximum(lum, 4) / lum[drawn].mean()) ** .6, 30, 255)
    a = nd.gaussian_filter(solid.astype('f4'), 5) * 255 if hair_['painted'] else alpha
    x0, y0, x1, y1 = [int(round(z * 1024)) for z in (*lo, *hi)]
    webp(Image.fromarray(np.dstack([lum] * 3 + [a]).astype('u1')[y0:y1, x0:x1]).resize((512, 512), Image.LANCZOS), 'hair-' + hid, 80)
print('total', sum(os.path.getsize(OUT + f) for f in os.listdir(OUT)) // 1024, 'KB')

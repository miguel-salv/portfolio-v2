"""Shading-only material realism for the pre-rendered homepage models.

Applied after each scene's own material pass:

- robot: end of robot_finish.apply_robot_finish() (studio reflections are added
  only by the catalogue renderer, not by the shared lab)
- vehicle: render_drive_by_wire.main() after setup_scene()
- matcher: render_monograph.py after its world and lights are created

Nothing here touches geometry, transforms, cameras, animation or displacement.
Every layer only rewires Principled BSDF inputs, and any Base Color, Roughness
or Normal input a material already drives is kept as the base of the new layer.
Procedural textures use Object coordinates multiplied by each object's world
scale, then converted to millimetres, so features have a physical size and
travel with animated parts.
"""
import math

import bpy

SCALE_ATTR = 'realism_scale'
TAG = 'Material realism'

# Millimetres per scene unit. The robot's 65 mm wheels are 1.1 units across,
# the vehicle is modelled in metres and the matcher is normalised to 5.5 units
# across its ~120 mm enclosure.
ROBOT_MM, VEHICLE_MM, MATCHER_MM = 60.0, 1000.0, 22.0


# Node helpers ---------------------------------------------------------------

def _feed(tree, socket, value):
    if isinstance(value, bpy.types.NodeSocket):
        tree.links.new(value, socket)
    else:
        socket.default_value = value


def _math(tree, operation, a, b=None, clamp=False):
    node = tree.nodes.new('ShaderNodeMath')
    node.operation = operation
    node.use_clamp = clamp
    _feed(tree, node.inputs[0], a)
    if b is not None:
        _feed(tree, node.inputs[1], b)
    return node.outputs[0]


def _remap(tree, value, from_min, from_max, to_min=0.0, to_max=1.0, smooth=False):
    node = tree.nodes.new('ShaderNodeMapRange')
    node.clamp = True
    if smooth:
        node.interpolation_type = 'SMOOTHSTEP'
    _feed(tree, node.inputs['Value'], value)
    node.inputs['From Min'].default_value = from_min
    node.inputs['From Max'].default_value = from_max
    node.inputs['To Min'].default_value = to_min
    node.inputs['To Max'].default_value = to_max
    return node.outputs['Result']


def _socket(node, identifier):
    return next(s for s in node.inputs if s.identifier == identifier)


def _mix_color(tree, factor, a, b, blend='MIX'):
    node = tree.nodes.new('ShaderNodeMix')
    node.data_type = 'RGBA'
    node.blend_type = blend
    node.clamp_result = True
    _feed(tree, _socket(node, 'Factor_Float'), factor)
    _feed(tree, _socket(node, 'A_Color'), a)
    _feed(tree, _socket(node, 'B_Color'), b)
    return next(s for s in node.outputs if s.identifier == 'Result_Color')


def _source(socket):
    """The socket currently driving an input, or its constant value."""
    if socket.is_linked:
        return socket.links[0].from_socket
    value = socket.default_value
    return tuple(value) if hasattr(value, '__len__') else value


def _rgba(color):
    return (*color, 1) if len(color) == 3 else tuple(color)


class _Space:
    """Shared coordinate nodes for one material, in millimetres."""

    def __init__(self, tree, mm):
        self.tree, self.mm, self._coords = tree, mm, None

    def units(self, millimetres):
        return millimetres / self.mm

    @property
    def coords(self):
        if self._coords is None:
            tree = self.tree
            texcoord = tree.nodes.new('ShaderNodeTexCoord')
            scale = tree.nodes.new('ShaderNodeAttribute')
            scale.attribute_type = 'OBJECT'
            scale.attribute_name = SCALE_ATTR
            factor = _math(tree, 'MULTIPLY', scale.outputs['Fac'], self.mm)
            vector = tree.nodes.new('ShaderNodeVectorMath')
            vector.operation = 'SCALE'
            tree.links.new(texcoord.outputs['Object'], vector.inputs[0])
            tree.links.new(factor, vector.inputs['Scale'])
            self._coords = vector.outputs['Vector']
        return self._coords

    def noise(self, size_mm, detail=3.0, stretch=None):
        tree = self.tree
        vector = self.coords
        if stretch:
            node = tree.nodes.new('ShaderNodeVectorMath')
            node.operation = 'MULTIPLY'
            tree.links.new(vector, node.inputs[0])
            node.inputs[1].default_value = stretch
            vector = node.outputs['Vector']
        noise = tree.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 1 / size_mm
        noise.inputs['Detail'].default_value = detail
        noise.inputs['Roughness'].default_value = .55
        tree.links.new(vector, noise.inputs['Vector'])
        return noise.outputs['Fac']

    def smudges(self, size_mm):
        """Soft, sparse blotches: Voronoi cells thresholded and broken by noise."""
        tree = self.tree
        voronoi = tree.nodes.new('ShaderNodeTexVoronoi')
        voronoi.feature = 'F1'
        voronoi.inputs['Scale'].default_value = 1 / size_mm
        voronoi.inputs['Randomness'].default_value = 1
        tree.links.new(self.coords, voronoi.inputs['Vector'])
        cells = _remap(tree, voronoi.outputs['Distance'], .38, .08, smooth=True)
        breakup = _remap(tree, self.noise(size_mm * .45, 2), .42, .62, smooth=True)
        return _math(tree, 'MULTIPLY', cells, breakup)

    def layers(self, period_mm):
        """Printed layer lines: a sine of the object's height in millimetres."""
        tree = self.tree
        separate = tree.nodes.new('ShaderNodeSeparateXYZ')
        tree.links.new(self.coords, separate.inputs['Vector'])
        phase = _math(tree, 'MULTIPLY', separate.outputs['Z'], 2 * math.pi / period_mm)
        return _remap(tree, _math(tree, 'SINE', phase), -1, 1)


def finish(mat, mm, *, base=None, metallic=None, roughness=None, specular=None,
           bevel=0.0, cavity=0.0, cavity_dark=0.0, cavity_rough=0.0,
           dust=0.0, dust_color=(.30, .29, .27),
           edge=0.0, edge_color=None, edge_lighten=0.0, edge_polish=0.0,
           edge_metal=0.0, edge_width=.35,
           vary=0.0, vary_mm=6.0, smudge=0.0, smudge_mm=18.0,
           grain=0.0, grain_mm=.25, grain_stretch=None, layers_mm=None, layer_strength=.12,
           sheen=0.0, sheen_rough=.45, sss=0.0, sss_mm=1.0, sss_radius=None,
           coat=None, coat_rough=.18, coat_ior=1.5):
    """Layer physical surface detail onto one material.

    Lengths are millimetres. bevel rounds shading normals at hard edges;
    cavity is the local ambient-occlusion reach that darkens (cavity_dark),
    roughens (cavity_rough) and dusts (dust) crevices; edge is the wear mask
    strength taken from the bevel-versus-true-normal difference; vary and
    smudge modulate roughness; grain is a fine bump.
    """
    if mat is None or not mat.use_nodes or mat.node_tree.nodes.get(TAG):
        return False
    tree = mat.node_tree
    bsdf = next((n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        return False
    # A marker node, not a material property: a pass that rebuilds the tree
    # (robot_finish._surface) clears it, so the layers are applied again.
    marker = tree.nodes.new('NodeFrame')
    marker.name = marker.label = TAG
    space = _Space(tree, mm)
    inputs = bsdf.inputs

    for name, value in (('Base Color', base), ('Metallic', metallic),
                        ('Roughness', roughness), ('Specular IOR Level', specular)):
        if value is not None:
            if name == 'Base Color':
                value = _rgba(value)
            inputs[name].default_value = value
    if coat is not None:
        inputs['Coat Weight'].default_value = coat
        inputs['Coat Roughness'].default_value = coat_rough
        inputs['Coat IOR'].default_value = coat_ior
    if sheen:
        inputs['Sheen Weight'].default_value = sheen
        inputs['Sheen Roughness'].default_value = sheen_rough
    if sss:
        inputs['Subsurface Weight'].default_value = sss
        inputs['Subsurface Scale'].default_value = space.units(sss_mm)
        if sss_radius:
            inputs['Subsurface Radius'].default_value = sss_radius

    # Normal: keep an existing normal chain and round its edges.
    normal = _source(inputs['Normal']) if inputs['Normal'].is_linked else None
    bevel_node = None
    if bevel or edge:
        existing = normal.node if normal is not None else None
        if existing is not None and existing.type == 'BEVEL':
            bevel_node = existing
        else:
            bevel_node = tree.nodes.new('ShaderNodeBevel')
            bevel_node.samples = 6
            bevel_node.inputs['Radius'].default_value = space.units(bevel or .3)
            if not bevel:
                pass  # Edge mask only; the shading normal is unchanged.
            elif existing is not None and existing.type == 'BUMP' and not existing.inputs['Normal'].is_linked:
                # Feed the rounded normal under the existing bump.
                tree.links.new(bevel_node.outputs['Normal'], existing.inputs['Normal'])
            elif normal is not None:
                tree.links.new(normal, bevel_node.inputs['Normal'])
                normal = bevel_node.outputs['Normal']
            else:
                normal = bevel_node.outputs['Normal']
    height = None
    if grain:
        height = space.noise(grain_mm, 4, grain_stretch)
    if layers_mm:
        lines = space.layers(layers_mm)
        height = lines if height is None else _math(tree, 'ADD', _math(tree, 'MULTIPLY', height, .35), lines)
    if height is not None:
        bump = tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = grain or layer_strength
        bump.inputs['Distance'].default_value = space.units(max(grain_mm, layers_mm or 0) * .2)
        tree.links.new(height, bump.inputs['Height'])
        if normal is not None:
            tree.links.new(normal, bump.inputs['Normal'])
        normal = bump.outputs['Normal']
    if normal is not None:
        tree.links.new(normal, inputs['Normal'])

    # Masks.
    cavity_mask = None
    if cavity:
        ao = tree.nodes.new('ShaderNodeAmbientOcclusion')
        ao.only_local = True
        ao.samples = 8
        ao.inputs['Distance'].default_value = space.units(cavity)
        cavity_mask = _remap(tree, ao.outputs['AO'], .95, .35, smooth=True)
    edge_mask = None
    if edge and bevel_node is not None:
        geometry = tree.nodes.new('ShaderNodeNewGeometry')
        dot = tree.nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        tree.links.new(bevel_node.outputs['Normal'], dot.inputs[0])
        tree.links.new(geometry.outputs['Normal'], dot.inputs[1])
        edge_mask = _remap(tree, dot.outputs['Value'], .995, 1 - edge_width, smooth=True)
        # Wear is uneven along an edge.
        wear = _remap(tree, space.noise(2.5, 3), .35, .65)
        edge_mask = _math(tree, 'MULTIPLY', _math(tree, 'MULTIPLY', edge_mask, wear), edge, clamp=True)

    # Base color.
    color = _source(inputs['Base Color'])
    changed = False
    if cavity_mask is not None and dust:
        color = _mix_color(tree, _math(tree, 'MULTIPLY', cavity_mask, dust, clamp=True), color, _rgba(dust_color))
        changed = True
    if cavity_mask is not None and cavity_dark:
        shade = 1 - cavity_dark
        color = _mix_color(tree, cavity_mask, color, (shade, shade, shade, 1), 'MULTIPLY')
        changed = True
    if edge_mask is not None and edge_color is not None:
        color = _mix_color(tree, edge_mask, color, _rgba(edge_color))
        changed = True
    if edge_mask is not None and edge_lighten:
        color = _mix_color(tree, _math(tree, 'MULTIPLY', edge_mask, edge_lighten), color, (1, 1, 1, 1), 'SCREEN')
        changed = True
    if changed:
        tree.links.new(color, inputs['Base Color'])

    if edge_mask is not None and edge_metal:
        metal = _source(inputs['Metallic'])
        tree.links.new(_math(tree, 'ADD', metal, _math(tree, 'MULTIPLY', edge_mask, edge_metal), clamp=True),
                       inputs['Metallic'])

    # Roughness.
    rough = _source(inputs['Roughness'])
    terms = []
    if vary:
        terms.append(_math(tree, 'MULTIPLY', _math(tree, 'SUBTRACT', space.noise(vary_mm, 3), .5), 2 * vary))
    if smudge:
        terms.append(_math(tree, 'MULTIPLY', space.smudges(smudge_mm), smudge))
    if cavity_mask is not None and cavity_rough:
        terms.append(_math(tree, 'MULTIPLY', cavity_mask, cavity_rough))
    if edge_mask is not None and edge_polish:
        terms.append(_math(tree, 'MULTIPLY', edge_mask, -edge_polish))
    if terms:
        for term in terms:
            rough = _math(tree, 'ADD', rough, term)
        tree.links.new(_math(tree, 'MAXIMUM', _math(tree, 'MINIMUM', rough, 1), .02), inputs['Roughness'])
    return True


def tag_scales(scene):
    """Store each mesh object's world scale for the Object-coordinate textures."""
    for obj in scene.objects:
        if obj.type == 'MESH':
            scale = obj.matrix_world.to_scale()
            obj[SCALE_ATTR] = (abs(scale.x) + abs(scale.y) + abs(scale.z)) / 3


def _materials(scene):
    found = {}
    for obj in scene.objects:
        for slot in obj.material_slots:
            if slot.material:
                found.setdefault(slot.material.name, slot.material)
    return found


def _base_name(name):
    head, _, tail = name.rpartition('.')
    return head if head and tail.isdigit() else name


# Studio reflections -----------------------------------------------------------

def studio_reflections(scene, strength=1.0, warmth=(1.0, .97, .93), azimuth=None, ambient=(.06, .12), floor=None,
                       boxes=1.0):
    """Give glossy rays a studio to reflect; camera and diffuse rays are unchanged.

    The authored world still lights the scene and stays behind the transparent
    film. Only glossy rays see an overhead softbox, two vertical strip boxes on
    the camera side and a darker floor, so metals and coats have something to
    describe their form instead of a flat gray dome.

    ambient is the radiance of the rest of the dome from the horizon to the
    zenith, before strength. Keep it near the authored world: darker leaves
    polished metal dull, brighter puts a gray veil over rough black plastic.
    floor defaults to a little under the horizon level: vertical metal such as
    header pins mirrors the floor, and a black floor turns it dark.
    boxes scales the softbox and strips alone, so a bright authored world can
    keep its ambient level without clipping polished metal under AgX.
    """
    world = scene.world
    if world is None or not world.use_nodes:
        return False
    tree = world.node_tree
    if tree.nodes.get('Realism studio mix'):
        return False
    output = next((n for n in tree.nodes if n.type == 'OUTPUT_WORLD' and n.is_active_output), None)
    if output is None or not output.inputs['Surface'].is_linked:
        return False
    authored = output.inputs['Surface'].links[0].from_socket

    if azimuth is None:
        # Horizontal direction from the subject to the camera.
        camera = scene.camera
        azimuth = math.atan2(camera.location.y, camera.location.x) if camera else -math.pi / 2

    texcoord = tree.nodes.new('ShaderNodeTexCoord')
    separate = tree.nodes.new('ShaderNodeSeparateXYZ')
    direction = tree.nodes.new('ShaderNodeVectorMath')
    direction.operation = 'NORMALIZE'
    tree.links.new(texcoord.outputs['Generated'], direction.inputs[0])
    tree.links.new(direction.outputs['Vector'], separate.inputs['Vector'])
    x, y, z = separate.outputs['X'], separate.outputs['Y'], separate.outputs['Z']
    angle = _math(tree, 'ARCTAN2', y, x)

    def strip(center, half_width, z_low, z_high):
        offset = _math(tree, 'ADD', _math(tree, 'SUBTRACT', angle, center), 3 * math.pi)
        distance = _math(tree, 'ABSOLUTE', _math(tree, 'SUBTRACT',
                                                 _math(tree, 'FLOORED_MODULO', offset, 2 * math.pi), math.pi))
        across = _remap(tree, distance, half_width + .06, half_width, smooth=True)
        rise = _remap(tree, z, z_low - .08, z_low, smooth=True)
        fall = _remap(tree, z, z_high + .08, z_high, smooth=True)
        return _math(tree, 'MULTIPLY', across, _math(tree, 'MULTIPLY', rise, fall))

    softbox = _remap(tree, z, .78, .92, smooth=True)
    key = strip(azimuth + math.radians(48), .20, .05, .62)
    side = strip(azimuth - math.radians(70), .12, .02, .50)
    sky = _remap(tree, z, -.10, .55, *ambient)
    radiance = sky
    for mask, level in ((softbox, 3.2), (key, 2.6), (side, 1.5)):
        radiance = _math(tree, 'ADD', radiance, _math(tree, 'MULTIPLY', mask, level * boxes))
    above = _remap(tree, z, -.06, .02, smooth=True)
    radiance = _math(tree, 'ADD', _math(tree, 'MULTIPLY', radiance, above),
                     _math(tree, 'MULTIPLY', _math(tree, 'SUBTRACT', 1, above),
                           ambient[0] * .7 if floor is None else floor))

    studio = tree.nodes.new('ShaderNodeBackground')
    studio.inputs['Color'].default_value = _rgba(warmth)
    tree.links.new(_math(tree, 'MULTIPLY', radiance, strength), studio.inputs['Strength'])
    path = tree.nodes.new('ShaderNodeLightPath')
    mix = tree.nodes.new('ShaderNodeMixShader')
    mix.name = 'Realism studio mix'
    tree.links.new(path.outputs['Is Glossy Ray'], mix.inputs['Fac'])
    tree.links.new(authored, mix.inputs[1])
    tree.links.new(studio.outputs['Background'], mix.inputs[2])
    tree.links.new(mix.outputs['Shader'], output.inputs['Surface'])
    return True


# Recipes ------------------------------------------------------------------------

def apply_robot(scene):
    """Collection robot: worn molded plastics, dusty rubber, coated boards.

    Black rubber gets no sheen: even a 0.15 sheen layer lifts it about 10%
    toward gray under the catalogue lights.
    """
    tag_scales(scene)
    mats = _materials(scene)
    mm = ROBOT_MM

    def go(name, **options):
        if name in mats:
            finish(mats[name], mm, **options)

    for name in ('Wheel rubber', 'Raised tread'):
        go(name, cavity=4, dust=.22, dust_color=(.075, .072, .068),
           cavity_rough=.05, vary=.05, vary_mm=5, smudge=.06, smudge_mm=14, grain=.10, grain_mm=.35, bevel=.4)
    go('Utility yellow', sss=.12, sss_mm=1.2, sss_radius=(1, .55, .15), bevel=.45, cavity=3, cavity_dark=.30,
       dust=.15, edge=.8, edge_lighten=.08, vary=.03, vary_mm=8, smudge=.10, smudge_mm=12)
    go('Hub inset yellow', sss=.18, sss_mm=1.0, sss_radius=(1, .55, .15), bevel=.3, cavity=2.5, cavity_dark=.35,
       dust=.15, vary=.03)
    for name in ('Satin black housings', 'Power bank shell', 'Power bank top', 'Charcoal polymer'):
        go(name, bevel=.6, cavity=3, cavity_dark=.25, dust=.03, edge=.9, edge_lighten=.025, edge_polish=.08,
           vary=.06, vary_mm=7, smudge=.20, smudge_mm=14, grain=.04, grain_mm=.2)
    for name in ('Printed PLA', 'Collection arm black'):
        go(name, bevel=.5, cavity=2.5, cavity_dark=.25, dust=.05, edge=.8, edge_lighten=.03, edge_polish=.06,
           vary=.05, vary_mm=6, smudge=.16, smudge_mm=14)
    go('Robot satin aluminum cans', base=(.80, .81, .82), roughness=.30, bevel=.25, cavity=2, cavity_dark=.35,
       edge=.8, edge_polish=.10, vary=.04, vary_mm=3, smudge=.06, smudge_mm=8)
    go('Robot tin plated connectors', base=(.72, .73, .74), cavity=1.5, cavity_dark=.40,
       edge=.6, edge_polish=.08, smudge=.05, smudge_mm=6)
    go('Brushed steel', base=(.68, .69, .70), cavity=1.5, cavity_dark=.35, edge=.6, edge_polish=.06)
    go('Dark anodized metal', bevel=.3, cavity=1.5, cavity_dark=.3, edge=.9, edge_lighten=.10, edge_polish=.08,
       smudge=.06)
    go('Main circuit board', coat=.22, coat_rough=.24, cavity=1.5, cavity_dark=.30, vary=.04, vary_mm=4)
    for name in ('Arduino Uno blue', 'L298N red'):
        go(name, coat=.25, coat_rough=.22, cavity=1.5, cavity_dark=.30, vary=.04, vary_mm=4)
    go('Screw terminal blue', bevel=.25, cavity=1.2, cavity_dark=.30, sss=.12, sss_mm=.6)
    for name in ('White cable', 'Red cable', 'Orange cable', 'Black cable',
                 'Brown jumper', 'Yellow jumper', 'Green jumper', 'Blue jumper'):
        go(name, sheen=.06, sheen_rough=.4, vary=.04, vary_mm=4, cavity=1.5, cavity_dark=.25)
    # The CAD Raspberry Pi keeps the Drive-by-Wire finishes; its molded parts
    # and the brass standoffs get the same wear as the car's.
    go('Pi black molded plastic', bevel=.1, cavity=.8, cavity_dark=.3, vary=.03, vary_mm=2)
    go('Brass standoffs', base=(.78, .57, .26), metallic=1, roughness=.32, specular=.5, bevel=.15,
       cavity=1.5, cavity_dark=.35, edge=.6, edge_polish=.08, vary=.05, vary_mm=2, smudge=.06, smudge_mm=6)
    for name in ('Warm cream plywood', 'Cream top veneer'):
        go(name, bevel=.5, cavity=3, cavity_dark=.25, dust=.10, edge=.6, edge_lighten=.05, smudge=.06, smudge_mm=25)
    go('Plywood laminated edge', bevel=.5, cavity=2, cavity_dark=.25, vary=.04)


# Controller GLB materials arrive with glTF defaults (Metallic 1, Roughness 1).
# Assign each KiCad component material by name; the imported base colors were
# checked against the parts they cover.
_TIN = ('mat_0', 'mat_1', 'mat_6', 'mat_13', 'mat_20', 'mat_40', 'mat_45')
_PLASTIC = ('mat_8', 'mat_9', 'mat_12', 'mat_17', 'mat_19', 'mat_39', 'mat_43',
            'mat_44', 'mat_46', 'mat_47', 'mat_48', 'mat_50')


def _controller_part(mat, mm):
    name = _base_name(mat.name)
    bsdf = mat.node_tree.nodes.get('Principled BSDF') if mat.use_nodes else None
    if bsdf is None or name == 'mat_56':
        return
    if name in _TIN:
        finish(mat, mm, metallic=1, roughness=.30, specular=.5, cavity=.6, cavity_dark=.35, vary=.04, vary_mm=.8)
    elif name in ('mat_11', 'mat_14'):
        finish(mat, mm, metallic=1, roughness=.32, cavity=.6, cavity_dark=.35)
    elif name == 'mat_7':
        # Polished gold on a black board mirrors the board; a slightly rougher
        # flash spreads the lamp highlights into a readable gold.
        finish(mat, mm, base=(.92, .70, .36), metallic=1, roughness=.38, cavity=.5, cavity_dark=.15)
    elif name == 'mat_38':
        finish(mat, mm, metallic=1, roughness=.34, bevel=.1, cavity=.5, cavity_dark=.40)
    elif name in ('mat_4', 'mat_10'):
        finish(mat, mm, metallic=0, roughness=.52, specular=.45, vary=.05, vary_mm=1.5, cavity=.4, cavity_dark=.2)
    elif name in ('mat_2', 'mat_3', 'mat_41'):
        finish(mat, mm, metallic=0, roughness=.45, specular=.5, cavity=.4, cavity_dark=.25)
    elif name in ('mat_5', 'mat_51'):
        finish(mat, mm, metallic=0, roughness=.48, sss=.25, sss_mm=.6, sss_radius=(1, .8, .55),
               cavity=.5, cavity_dark=.3)
    elif name in _PLASTIC:
        finish(mat, mm, metallic=0, roughness=.40, specular=.45, bevel=.1, cavity=.6, cavity_dark=.3,
               vary=.04, vary_mm=2)
    elif name in ('mat_15', 'mat_16'):
        finish(mat, mm, metallic=0, roughness=.48, specular=.4, cavity=.5, cavity_dark=.3, vary=.04, vary_mm=3)
    elif name == 'mat_18':
        finish(mat, mm, metallic=0, roughness=.08, coat=.6, coat_rough=.05)
    elif name == 'mat_42':
        finish(mat, mm, metallic=0, roughness=.6)
    elif name == 'mat_49':
        finish(mat, mm, metallic=.5, roughness=.42, bevel=.15, cavity=1, cavity_dark=.35, edge=.6, edge_lighten=.06)


# Printed body parts in the assembled GLB keep their exported finishes; give
# anything named like a print layer lines and a PLA response.
_PRINTED_WORDS = ('body', 'shell', 'wing', 'grille', 'pla', 'print')


def apply_vehicle(scene, reflections=True):
    """Drive-by-Wire: controller component fix and worn, dusty chassis finishes."""
    tag_scales(scene)
    mm = VEHICLE_MM
    for mat in _materials(scene).values():
        name = _base_name(mat.name)
        if name.startswith('mat_'):
            _controller_part(mat, mm)
        elif name == 'Satin black sheet metal':
            finish(mat, mm, metallic=.35, roughness=.42, bevel=.25, cavity=4, cavity_dark=.25, dust=.08,
                   dust_color=(.20, .19, .18), edge=.9, edge_lighten=.05, edge_polish=.08,
                   vary=.04, vary_mm=12, smudge=.10, smudge_mm=22)
        elif name == 'Rubber tires':
            finish(mat, mm, cavity=3, dust=.22, dust_color=(.075, .072, .068),
                   cavity_rough=.05, vary=.05, vary_mm=4, smudge=.06, smudge_mm=12, grain=.10, grain_mm=.3)
        elif name == 'Red wheel hubs':
            finish(mat, mm, roughness=.45, coat=.45, coat_rough=.16, bevel=.25, cavity=2, cavity_dark=.3,
                   edge=.6, edge_lighten=.06)
        elif name in ('Brass hardware', 'Servo brass', 'Illustrated brass standoffs'):
            finish(mat, mm, base=(.86, .66, .36), metallic=1, roughness=.38, bevel=.12, cavity=1, cavity_dark=.4,
                   edge=.7, edge_polish=.12, vary=.05, vary_mm=2)
        elif name == 'Silver linkages':
            finish(mat, mm, bevel=.15, cavity=1, cavity_dark=.35, edge=.7, edge_polish=.10, vary=.04, vary_mm=3)
        elif name == 'Motor and hub housings':
            finish(mat, mm, bevel=.25, cavity=2, cavity_dark=.3, edge=.8, edge_lighten=.05, edge_polish=.08,
                   smudge=.08, smudge_mm=12)
        elif name in ('Black fasteners', 'Steel screws', 'Dark hardware', 'Black screws'):
            finish(mat, mm, bevel=.1, cavity=.8, cavity_dark=.4, edge=.6, edge_polish=.08)
        elif name == 'Servo body':
            finish(mat, mm, bevel=.3, cavity=1.5, cavity_dark=.25, edge=.6, edge_lighten=.03, vary=.04, smudge=.08)
        elif name == 'Encoder boards':
            finish(mat, mm, coat=.2, coat_rough=.25, cavity=.8, cavity_dark=.3)
        elif name == 'Black soldermask':
            finish(mat, mm, coat=.25, coat_rough=.22, cavity=1, cavity_dark=.3, vary=.03, vary_mm=4)
        elif name == 'Nylon Pi supports':
            finish(mat, mm, sss=.25, sss_mm=.8, sss_radius=(1, .85, .6), cavity=1, cavity_dark=.3)
        elif name == 'Pi black molded plastic':
            finish(mat, mm, bevel=.1, cavity=.8, cavity_dark=.3, vary=.03, vary_mm=2)
        elif any(word in name.lower() for word in _PRINTED_WORDS):
            finish(mat, mm, metallic=0, roughness=.55, specular=.42, layers_mm=.2, layer_strength=.10,
                   sss=.12, sss_mm=1, bevel=.3, cavity=3, cavity_dark=.25, smudge=.08, smudge_mm=18)
    if reflections:
        # The vehicle scene exposes at -1.25, so its studio is brighter.
        # The camera is placed per frame later, so give its heading explicitly.
        studio_reflections(scene, strength=1.9, azimuth=math.atan2(-.43, .33), ambient=(.16, .24),
                           boxes=.3)


def apply_matcher(scene, reflections=False):
    """Impedance matcher: cast aluminum, printed housing, painted steppers.

    No studio by default: the owner preferred the cool reflections the
    authored graphite world gives the aluminum. Base colors stay close to the
    builder's cool tint; only fine surface detail is layered on.
    """
    tag_scales(scene)
    mats = _materials(scene)
    mm = MATCHER_MM

    def go(name, **options):
        if name in mats:
            finish(mats[name], mm, **options)

    go('Exhibit — cast aluminum', base=(.58, .62, .64), metallic=1, roughness=.27, specular=.5,
       grain=.12, grain_mm=.12, cavity=6, cavity_dark=.45, cavity_rough=.06, edge=.8, edge_polish=.12,
       vary=.05, vary_mm=9, smudge=.07, smudge_mm=20)
    go('Exhibit — capacitor aluminum', base=(.75, .78, .80), roughness=.18, cavity=.8, cavity_dark=.45,
       edge=.5, edge_polish=.06, vary=.04, vary_mm=4)
    go('Exhibit — printed blue housing', roughness=.46, layers_mm=.2, layer_strength=.12, sss=.15, sss_mm=1.2,
       sss_radius=(.35, .55, 1), bevel=.35, cavity=3, cavity_dark=.30, edge=.5, edge_lighten=.05,
       smudge=.08, smudge_mm=14)
    go('Exhibit — motor body', metallic=0, roughness=.44, coat=.15, coat_rough=.3, bevel=.4, cavity=2,
       cavity_dark=.3, edge=1.0, edge_color=(.52, .54, .56), edge_metal=.9, edge_polish=.18, edge_width=.3,
       smudge=.08, smudge_mm=12)
    # An unlit OLED is glossy near-black glass: sharp reflections, no haze.
    go('Exhibit — OLED glass', roughness=.05, specular=.5)
    go('Exhibit — brass shaft', bevel=.1, cavity=.8, cavity_dark=.35, edge=.6, edge_polish=.08, vary=.04, vary_mm=2)
    go('Exhibit — capacitor frame and hardware', bevel=.15, cavity=1, cavity_dark=.35, edge=.6, edge_polish=.08)
    # Stainless screws: dark hex sockets, polished rims; black ABS knob with mould sheen.
    go('Exhibit — stainless fastener', bevel=.12, cavity=1.2, cavity_dark=.55, cavity_rough=.1, edge=.7,
       edge_polish=.12, vary=.04, vary_mm=1.5, grain=.06, grain_mm=.05)
    go('Exhibit — black plastic knob', bevel=.25, cavity=1, cavity_dark=.3, edge=.4, edge_lighten=.06,
       vary=.05, vary_mm=2, smudge=.08, smudge_mm=6)
    # SO-239 sockets: bright nickel plate, PTFE insulators, silver-plated contacts.
    go('Exhibit — nickel connector', bevel=.12, cavity=1.2, cavity_dark=.5, edge=.6, edge_polish=.1,
       vary=.04, vary_mm=2, grain=.05, grain_mm=.05)
    go('Exhibit — PTFE insulator', bevel=.15, cavity=1, cavity_dark=.2, sss=.2, sss_mm=.8, vary=.03, vary_mm=2)
    go('Exhibit — silver contact', bevel=.08, cavity=.8, cavity_dark=.4, edge=.4, edge_polish=.08)
    go('Exhibit — brown phenolic support', bevel=.25, cavity=1.5, cavity_dark=.3, vary=.05, vary_mm=3, smudge=.06)
    go('Exhibit — white rear insulating support', bevel=.25, cavity=1.5, cavity_dark=.25, dust=.08,
       vary=.04, vary_mm=4, sss=.15, sss_mm=1)
    go('Exhibit — enamelled copper winding', coat=.45, coat_rough=.12, cavity=1, cavity_dark=.35)
    for name in ('Exhibit — red RF insulation', 'Exhibit — black heat shrink'):
        go(name, sheen=.06, sheen_rough=.4, vary=.04, vary_mm=3, cavity=1, cavity_dark=.25)
    if reflections:
        # Hero camera heading; the inspection views share the same studio.
        # Dimmer than the robot's: bright aluminum must keep its silhouette and
        # rim detail on the light page.
        studio_reflections(scene, strength=1.0, azimuth=math.atan2(-12, 8), ambient=(.04, .08), boxes=.42)

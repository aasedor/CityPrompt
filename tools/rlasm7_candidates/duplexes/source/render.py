import bpy, sys, math, json
from mathutils import Vector
# usage: render.py file.glb outprefix size samples view:az:el:dist:lens[:tx:ty:tz] ...
f, out, size, spp = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f)
S = bpy.context.scene; lo = Vector((1e9,)*3); hi = -lo
for o in list(S.objects):
    if o.type != 'MESH': continue
    for c in o.bound_box:
        w = o.matrix_world@Vector(c); lo = Vector(map(min,lo,w)); hi = Vector(map(max,hi,w))
    for sl in o.material_slots:
        M = sl.material; M.use_nodes = True; nt = M.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = o.data.color_attributes[0].name
        for l in list(b.inputs['Base Color'].links): nt.links.remove(l)
        nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
        if M.name.startswith('Light'): b.inputs['Emission Strength'].default_value = 3
        if M.name.startswith('Glazing'): b.inputs['Alpha'].default_value = .2
c = (lo+hi)/2; D = max((hi-lo).length, 1)
bpy.ops.mesh.primitive_plane_add(size=D*30, location=(c.x,c.y,-.01)); g = bpy.context.object
gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.42,.42,.44,1); g.data.materials.append(gm)
W = bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (.72,.8,.92,1); W.node_tree.nodes['Background'].inputs[1].default_value = .75
sun = bpy.data.lights.new('s','SUN'); sun.energy = 3.4; sun.angle = .03; sun.color = (1,.94,.85); so = bpy.data.objects.new('s',sun); S.collection.objects.link(so); so.rotation_euler = (math.radians(48),0,math.radians(38))
S.render.engine = 'CYCLES'; S.cycles.samples = spp; S.cycles.use_denoising = True; S.cycles.max_bounces = 5; S.cycles.device = 'CPU'
S.view_settings.view_transform = 'Standard'; S.view_settings.exposure = -.45
S.render.image_settings.file_format = 'JPEG'; S.render.image_settings.quality = 92; S.render.use_persistent_data = True
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera = co
for v in sys.argv[5:]:
    q = v.split(':'); n, az, el, dist, lens = q[0], *map(float,q[1:5])
    t = Vector((float(q[5]), -float(q[7]), float(q[6]))) if len(q) > 5 else c
    az, el = math.radians(az), math.radians(el); d = dist*D
    co.location = t+Vector((math.sin(az)*math.cos(el), -math.cos(az)*math.cos(el), math.sin(el)))*d
    co.rotation_euler = (t-co.location).to_track_quat('-Z','Y').to_euler(); cam.lens = lens; cam.clip_end = 5000
    S.render.resolution_x = size; S.render.resolution_y = int(size*.75); S.render.filepath = f'{out}_{n}.jpg'; bpy.ops.render.render(write_still=True)

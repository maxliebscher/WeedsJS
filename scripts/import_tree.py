"""Load mature tree arrays into a Blender scene with shared Cycles geometry."""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np


def material(surface=None, smooth=False):
    mat = bpy.data.materials.new("Blade" if surface else "Bark")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new
    link = mat.node_tree.links.new
    shader = mat.node_tree.nodes.get("Principled BSDF")
    pigment = node("ShaderNodeAttribute")
    pigment.attribute_name = "pigment"
    color = pigment.outputs[0]
    if surface:
        tint = node("ShaderNodeAttribute")
        tint.attribute_type = "INSTANCER"
        tint.attribute_name = "tint"
        mix = node("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1
        link(color, mix.inputs[1])
        link(tint.outputs[0], mix.inputs[2])
        color = mix.outputs[0]
        shader.inputs["Roughness"].default_value = surface["roughness"]
        transmission = node("ShaderNodeBsdfTranslucent")
        if "through" in surface:
            # Both lobes already carry their share of the incident light.
            def tinted(factors, reverse=None):
                product = node("ShaderNodeMixRGB")
                product.blend_type = "MULTIPLY"
                product.inputs[0].default_value = 1
                if reverse is not None:
                    link(reverse, product.inputs[0])
                link(color, product.inputs[1])
                product.inputs[2].default_value = (*factors, 1)
                return product.outputs[0]

            reverse = node("ShaderNodeNewGeometry").outputs["Backfacing"]
            roughness = node("ShaderNodeMath")
            roughness.operation = "MULTIPLY_ADD"
            link(reverse, roughness.inputs[0])
            roughness.inputs[1].default_value = surface["backRoughness"] - surface["roughness"]
            roughness.inputs[2].default_value = surface["roughness"]
            link(roughness.outputs[0], shader.inputs["Roughness"])
            link(tinted(surface["through"]), transmission.inputs[0])
            color = tinted(surface["back"], reverse)
            blend = node("ShaderNodeAddShader")
            link(shader.outputs[0], blend.inputs[0])
            link(transmission.outputs[0], blend.inputs[1])
        else:
            # Earlier exports contain a single scattering weight.
            link(color, transmission.inputs[0])
            blend = node("ShaderNodeMixShader")
            blend.inputs[0].default_value = surface["translucency"]
            link(shader.outputs[0], blend.inputs[1])
            link(transmission.outputs[0], blend.inputs[2])
        link(blend.outputs[0], mat.node_tree.nodes.get("Material Output").inputs[0])
    else:
        # Fine flakes and cross checks below the mesh sampling interval.
        coord = node("ShaderNodeTexCoord").outputs["Object"]
        def texture(scale, stretch):
            vector = node("ShaderNodeVectorMath")
            vector.operation = "MULTIPLY"
            vector.inputs[1].default_value = stretch
            link(coord, vector.inputs[0])
            grain = node("ShaderNodeTexNoise")
            grain.inputs["Scale"].default_value = scale
            grain.inputs["Detail"].default_value = 5
            link(vector.outputs[0], grain.inputs[0])
            return grain.outputs[0]

        def math_node(op, a, value):
            calc = node("ShaderNodeMath")
            calc.operation = op
            link(a, calc.inputs[0])
            if isinstance(value, float):
                calc.inputs[1].default_value = value
            else:
                link(value, calc.inputs[1])
            return calc.outputs[0]

        fibre = texture(94, (1, .24, 1))
        cuts = texture(32, (.84, 2.35, .84))
        distance = math_node("ABSOLUTE", math_node("SUBTRACT", cuts, .5), 0.)
        lines = math_node("MINIMUM", math_node("MULTIPLY", distance, 36.), 1.)
        cracks = math_node("MULTIPLY", lines, fibre)
        relief = math_node("ADD", fibre, math_node("MULTIPLY", cracks, .29))
        mix = node("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = .27 if smooth else .78
        link(color, mix.inputs[1])
        link(math_node("MULTIPLY", relief, 1.49), mix.inputs[2])
        color = mix.outputs[0]
        shader.inputs["Roughness"].default_value = .86
        bump = node("ShaderNodeBump")
        bump.inputs["Distance"].default_value = .001 if smooth else .005
        link(relief, bump.inputs["Height"])
        link(bump.outputs[0], shader.inputs["Normal"])
    link(color, shader.inputs[0])
    return mat


def mesh(name, arrays, bark, blade=None):
    data = bpy.data.meshes.new(name)
    points = np.asarray(arrays["position"], dtype="f").reshape(-1, 3)
    colors = np.asarray(arrays["color"], dtype="f").reshape(-1, 3)
    if blade:
        indices = np.asarray(arrays["index"]).reshape(-1, 3)
    else:
        # Weld the shared corners of the flat triangle export before shading.
        _, keys, reverse = np.unique(points.view("V12").ravel(), return_index=True, return_inverse=True)
        points, colors = points[keys], colors[keys]
        indices = reverse.reshape(-1, 3)
    data.from_pydata(points.tolist(), [], indices.tolist())
    data.materials.append(bark)
    if blade:
        data.materials.append(blade)
        for face in data.polygons[arrays["woodIndices"] // 3:]:
            face.material_index = 1
    elif "normal" in arrays:
        data.polygons.foreach_set("use_smooth", np.ones(len(indices), dtype=bool))
        data.normals_split_custom_set_from_vertices(np.asarray(arrays["normal"]).reshape(-1, 3)[keys].tolist())
    pigment = data.color_attributes.new(name="pigment", type="FLOAT_COLOR", domain="POINT")
    pigment.data.foreach_set("color", np.column_stack((colors, np.ones(len(points)))).astype("f").ravel())
    return bpy.data.objects.new(name, data)


def load_tree(path):
    with open(path, encoding="utf-8") as source:
        tree = json.load(source)
    collection = bpy.data.collections.new(tree["kind"])
    bark, blade = material(smooth=tree.get("kind") == "beech"), material(tree["surface"])
    collection.objects.link(mesh("Stem", tree.pop("wood"), bark))
    rows = np.asarray(tree["instances"], dtype="f")
    for i, twig in enumerate(tree["twigs"]):
        shoots = rows[rows[:, 0] == i]
        if not len(shoots):
            continue
        buds = bpy.data.meshes.new("Buds")
        buds.from_pydata(shoots[:, 1:4].tolist(), [], [])
        angles = np.column_stack((shoots[:, 5], shoots[:, 4], np.zeros(len(shoots))))
        for key, values in [("angles", angles), ("tint", shoots[:, 6:9])]:
            attr = buds.attributes.new(key, "FLOAT_VECTOR", "POINT")
            attr.data.foreach_set("vector", values.astype("f").ravel())
        holder = bpy.data.objects.new("Shoots", buds)
        collection.objects.link(holder)
        graph = bpy.data.node_groups.new("Twig instances", "GeometryNodeTree")
        holder.modifiers.new("Sprays", "NODES").node_group = graph
        for direction in ("INPUT", "OUTPUT"):
            graph.interface.new_socket(name="Geometry", in_out=direction, socket_type="NodeSocketGeometry")
        node, link = graph.nodes.new, graph.links.new
        instances = node("GeometryNodeInstanceOnPoints")
        info = node("GeometryNodeObjectInfo")
        info.inputs["Object"].default_value = mesh("Twig", twig, bark, blade)
        info.inputs["As Instance"].default_value = True
        rotation = node("GeometryNodeInputNamedAttribute")
        rotation.data_type = "FLOAT_VECTOR"
        rotation.inputs["Name"].default_value = "angles"
        link(rotation.outputs[0], instances.inputs["Rotation"])
        link(info.outputs["Geometry"], instances.inputs["Instance"])
        link(node("NodeGroupInput").outputs[0], instances.inputs[0])
        link(instances.outputs[0], node("NodeGroupOutput").inputs[0])
    tree_object = bpy.data.objects.new(tree["kind"], None)
    bpy.context.scene.collection.objects.link(tree_object)
    tree_object.instance_type = "COLLECTION"
    tree_object.instance_collection = collection
    tree_object.rotation_euler.x = math.pi / 2
    return tree_object


if __name__ == "__main__" and "--" in sys.argv:
    source, target = sys.argv[sys.argv.index("--") + 1:]
    if Path(target).exists():
        raise FileExistsError(target)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.engine = "CYCLES"
    load_tree(source)
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(target).resolve()))

// Type-check the public subpaths as a consumer. This file is never executed.
import {DoubleSide,MeshStandardMaterial} from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {vec3} from 'three/tsl'
import {createGrass,createCrop,createWallPlant,createHedge,createBiome,createSurfaceCover} from 'weedsjs'
import {createVineyard,createPlantGeometry} from 'weedsjs'
import {createWildPlant} from 'weedsjs/crops'
import {createTurf} from 'weedsjs/turf'
import {createRowCrops,rowLevels} from 'weedsjs/rows'
import {createClimbingPlant} from 'weedsjs/arches'
import {boxFaces,createCoat} from 'weedsjs/coat'
import {createPalmateWind} from 'weedsjs/palmate'
import {createTreeCard} from 'weedsjs/cards'
import {growTree,plantTrees,growMatureTree} from 'weedsjs/trees'
import {createMatureGrove,createGrove} from 'weedsjs/grove'
import {matureMaterial} from 'weedsjs/grove-nodes'
import {applyLeafTransmission,leafTransmissionGLSL,leafTransmittance} from 'weedsjs/transmission'
import {applyLeafTransmissionNode,leafTransmissionNode} from 'weedsjs/transmission-node'

const options={translucency:.55}
const material=new MeshStandardMaterial({side:DoubleSide})
const nodeMaterial=new MeshStandardNodeMaterial({side:DoubleSide})
const leaves=applyLeafTransmission(material,{...options,species:'apple'})
const plant=applyLeafTransmissionNode(nodeMaterial,{...options,species:'daisy',plant:true})
const t=vec3(...leafTransmittance('birch',.88,'autumn'))
const diffuse=leafTransmissionNode({lightColor:t,lightDirection:t,transmittance:t,vein:.3})
diffuse.add(t)
plant.roughness=leaves.roughness
leafTransmissionGLSL.includes('weedsLeafTransmission')
for(const factory of [createGrass,createCrop,createWildPlant,createWallPlant,createHedge,createVineyard,createBiome,createTurf]){
  factory(options).dispose()
}
createSurfaceCover({...options,geometry:createPlantGeometry('daisy')})
createRowCrops({...options,crops:[{row:.2,step:.15,levels:rowLevels('wheat')}],sample(_x,_z,out){out.crop=0}})
createClimbingPlant({...options,curves:[]})
createCoat(boxFaces({length:2,width:1,height:1}),{...options,material})
createPalmateWind(material,options)
const tree=growTree('apple'),places=[{at:[0,0,0] as [number,number,number]}]
plantTrees([tree],places,{wood:material,leaves,...options})
createGrove([[{tree,upTo:Infinity}]],places,{wood:material,leaves,...options}).set(options)
createMatureGrove([growMatureTree('oak',options)],places,{material:matureMaterial,...options})
const cardOptions:Parameters<typeof createTreeCard>[2]=options
void cardOptions
// @ts-expect-error Strength is numeric.
createGrass({translucency:'1'})
// @ts-expect-error A node adapter needs a node material.
applyLeafTransmissionNode(material)
// @ts-expect-error The classic adapter uses a different shader API.
applyLeafTransmission(nodeMaterial)

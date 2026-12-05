import type { Eye } from "./camera.ts";
import { createLightBuffer, createProgram, createTexture, type Program } from "./gl.ts";
import type { Files } from "./load.ts";
import { finishShaders, gridShaders, hullShaders, nebulaShaders } from "./shaders.ts";

/** How much of their light the parts of the hull behind others keep. */
const BEHIND = 0.15;

/** In metres, the same for every hull; measured on screenshots of EVE, so details might differ. */
const GRID_CELL = 182;

/** How far the grid is under the middle of the hull, in its size, unless the hull reaches lower. */
const GRID_DEPTH = 0.91;

/** Prepares to draw a hull and what is around it; returns what draws them. */
export function createScene(gl: WebGL2RenderingContext, { hull, normalMaps, nebula, grid }: Files) {
  const programs = {
    nebula: createProgram(gl, nebulaShaders),
    hull: createProgram(gl, hullShaders),
    grid: createProgram(gl, gridShaders),
    finish: createProgram(gl, finishShaders),
  };
  const light = createLightBuffer(gl);
  const textures = {
    nebula: createTexture(gl, nebula),
    normalMaps: normalMaps.map((image) => createTexture(gl, [image])),
    grid: createTexture(gl, [grid]),
  };
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, textures.nebula);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, hull.vertexData, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, hull.indices, gl.STATIC_DRAW);
  [3, 3, 2].forEach((size, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, i * 12);
  });

  const lowest = (hull.origin[1]! - hull.centre[1]!) / hull.size;
  const cell = GRID_CELL / hull.size;
  gl.useProgram(programs.hull.program);
  gl.uniform3fv(programs.hull.uniform("centre"), hull.centre);
  gl.uniform1f(programs.hull.uniform("size"), hull.size);
  gl.useProgram(programs.grid.program);
  gl.uniform1f(programs.grid.uniform("height"), Math.min(-Math.max(GRID_DEPTH, cell / 2), lowest));
  gl.uniform1f(programs.grid.uniform("cell"), cell);
  gl.useProgram(programs.finish.program);
  gl.uniform1i(programs.finish.uniform("mean"), 1);

  // Everything adds light to what is behind it.
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.depthFunc(gl.LEQUAL);

  const drawHull = (strength: number) => {
    gl.uniform1f(programs.hull.uniform("strength"), strength);
    let first = 0;
    hull.parts.forEach(({ triangles }, i) => {
      gl.bindTexture(gl.TEXTURE_2D, textures.normalMaps[i]!);
      gl.drawElements(gl.TRIANGLES, triangles * 3, gl.UNSIGNED_INT, first * 12);
      first += triangles;
    });
  };

  return ({ position, view }: Eye) => {
    const use = ({ program, uniform }: Program) => {
      gl.useProgram(program);
      gl.uniform3fv(uniform("eye"), position);
      gl.uniformMatrix3fv(uniform("view"), false, view);
    };
    light.bind();
    gl.enable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    use(programs.nebula);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.CULL_FACE);
    use(programs.hull);
    drawHull(BEHIND);
    // Finds the nearest parts first, and then adds the rest of their light.
    gl.depthMask(true);
    drawHull(0);
    drawHull(1 - BEHIND);
    gl.disable(gl.CULL_FACE);

    use(programs.grid);
    gl.bindTexture(gl.TEXTURE_2D, textures.grid);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    light.measure();
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(programs.finish.program);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, light.mean);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, light.texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
  };
}

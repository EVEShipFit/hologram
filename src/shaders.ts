/** The numbers that set the look are measured on screenshots of EVE, so details might differ. */

const common = `#version 300 es
precision highp float;

uniform vec3 eye;
// Turns to right, up and forward.
uniform mat3 view;

const float FOCAL = 1.762;
const float SHOULDER = 4.5;

/** EVE turns light into colour with a soft shoulder before white. */
vec3 shoulder(vec3 light) {
  return pow(1.0 - exp(-pow(light, vec3(SHOULDER))), vec3(1.0 / SHOULDER));
}

vec3 unshoulder(vec3 colour) {
  return pow(-log(1.0 - pow(min(colour, vec3(0.999)), vec3(SHOULDER))), vec3(1.0 / SHOULDER));
}

vec4 project(vec3 point) {
  vec3 seen = view * (point - eye);
  return vec4(seen.xy * FOCAL, seen.z - 0.1, seen.z);
}
`;

type Shaders = readonly [vertex: string, fragment: string];

/** A triangle over the whole canvas. */
const fullScreen = `${common}
out vec2 at;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
  gl_Position = vec4(at, 0.0, 1.0);
}`;

export const nebulaShaders: Shaders = [
  fullScreen,
  `${common}
in vec2 at;
uniform samplerCube nebula;
out vec4 colour;
void main() {
  // The images hold the colours EVE shows.
  vec3 direction = vec3(at / FOCAL, 1.0) * view;
  // With gradients of the direction, which are smooth also where it goes from one face of the cube to the next; some
  // renderers, like Mesa's on the CPU, draw a seam there otherwise.
  colour = vec4(unshoulder(textureGrad(nebula, direction, dFdx(direction), dFdy(direction)).rgb), 0.0);
}`,
];

export const hullShaders: Shaders = [
  `${common}
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
uniform vec3 centre;
uniform float size;
out vec3 point;
out vec3 smoothNormal;
out vec2 at;
void main() {
  point = (position - centre) / size;
  smoothNormal = normal;
  at = uv;
  gl_Position = project(point);
}`,
  `${common}
in vec3 point;
in vec3 smoothNormal;
in vec2 at;
uniform sampler2D normalMap;
uniform float strength;
out vec4 colour;

vec3 detailedNormal() {
  vec3 normal = normalize(smoothNormal);
  // Which way u and v go over the surface.
  vec3 across = cross(dFdy(point), normal);
  vec3 down = cross(normal, dFdx(point));
  vec2 dx = dFdx(at), dy = dFdy(at);
  vec3 u = across * dx.x + down * dy.x;
  vec3 v = across * dx.y + down * dy.y;
  float size = inversesqrt(max(max(dot(u, u), dot(v, v)), 1e-20));

  vec2 tilt = texture(normalMap, at).xy * 2.0 - 1.0;
  return normalize((u * tilt.x - v * tilt.y) * size + normal * sqrt(max(0.0, 1.0 - dot(tilt, tilt))));
}

void main() {
  float facing = clamp(dot(detailedNormal(), normalize(eye - point)), 0.0, 1.0);
  // Alpha holds the light of the ship apart, by which EVE dims what is behind it.
  float light = strength * 1.25 * (1.0 - facing);
  colour = vec4(light, light, light, light);
}`,
];

export const gridShaders: Shaders = [
  `${common}
uniform float height;
out vec3 point;
void main() {
  point = vec3(gl_VertexID & 1, 0, gl_VertexID >> 1) * 120.0 - 60.0;
  point.y = height;
  gl_Position = project(point);
}`,
  `${common}
in vec3 point;
uniform sampler2D grid;
uniform float cell;
out vec4 colour;

// Where the lines are in the texture.
const vec2 LINES = vec2(0.86, 0.98);

void main() {
  float light = pow(texture(grid, point.xz / cell + LINES).r, 1.174);
  float fade = 1.0 / (1.0 + exp((distance(point, eye) - 13.8) / 3.0));
  colour = vec4(light * fade * vec3(0.953, 1.205, 1.561), 0.0);
}`,
];

export const finishShaders: Shaders = [
  fullScreen,
  `${common}
uniform sampler2D light;
uniform sampler2D mean;
out vec4 colour;

/** The mean light of the ship above which EVE dims what is behind it, and how much. */
const float BRIGHT_SHIP = 0.041;
const float DIMMING = 0.56;

void main() {
  float ship = textureLod(mean, vec2(0.5), 20.0).a;
  float dim = min(1.0, pow(BRIGHT_SHIP / max(ship, 1e-4), DIMMING));
  // The light of the ship is white, and in alpha too.
  vec4 here = texelFetch(light, ivec2(gl_FragCoord.xy), 0);
  colour = vec4(shoulder((here.rgb - here.a) * dim + here.a), 1.0);
}`,
];

shader_type spatial;
render_mode unshaded, fog_disabled;

// 《五行靈域：百將亂鬥》 Godot 4.3+ 3D Skeletal Pixel-Art 1px Depth-Edge Outline Post-Process Shader
// Attach to a full-screen QuadMesh inside Camera3D inside a SubViewportContainer (stretch_shrink = 3).
uniform sampler2D screen_tex : hint_screen_texture, filter_nearest;
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
uniform vec3 outline_color : source_color = vec3(0.106, 0.071, 0.110);
uniform float depth_threshold = 0.35;

float linear_depth(vec2 uv, mat4 inv_proj) {
	float d = texture(depth_tex, uv).r;
	vec4 ndc = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
	vec4 view = inv_proj * ndc;
	return -view.z / view.w;
}

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

void fragment() {
	vec2 texel = 1.0 / VIEWPORT_SIZE;
	vec3 col = texture(screen_tex, SCREEN_UV).rgb;
	float dc = linear_depth(SCREEN_UV, INV_PROJECTION_MATRIX);
	float dl = linear_depth(SCREEN_UV + vec2(-texel.x, 0.0), INV_PROJECTION_MATRIX);
	float dr = linear_depth(SCREEN_UV + vec2( texel.x, 0.0), INV_PROJECTION_MATRIX);
	float du = linear_depth(SCREEN_UV + vec2(0.0,  texel.y), INV_PROJECTION_MATRIX);
	float dd = linear_depth(SCREEN_UV + vec2(0.0, -texel.y), INV_PROJECTION_MATRIX);

	float edge = max(max(dl - dc, dr - dc), max(du - dc, dd - dc));
	if (edge > depth_threshold) {
		ALBEDO = outline_color;
	} else {
		ALBEDO = col;
	}
}

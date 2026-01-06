use wasm_bindgen::prelude::*;
use std::f32::consts::PI;

/// 粒子系统 - 在 Rust 端维护所有粒子状态
#[wasm_bindgen]
pub struct ParticleSystem {
    width: f32,
    height: f32,
    positions: Vec<f32>,  // [x1, y1, x2, y2, ...]
    velocities: Vec<f32>, // [vx1, vy1, vx2, vy2, ...]
    colors: Vec<f32>,     // [h1, h2, ...] hue values
}

#[wasm_bindgen]
impl ParticleSystem {
    #[wasm_bindgen(constructor)]
    pub fn new(count: usize, width: f32, height: f32) -> ParticleSystem {
        let mut positions = Vec::with_capacity(count * 2);
        let mut velocities = Vec::with_capacity(count * 2);
        let mut colors = Vec::with_capacity(count);

        for i in 0..count {
            // 圆形分布初始化
            let angle = (i as f32 / count as f32) * PI * 2.0;
            let radius = 100.0 + (i as f32 % 200.0);
            positions.push(width / 2.0 + angle.cos() * radius);
            positions.push(height / 2.0 + angle.sin() * radius);

            // 初始速度
            velocities.push((angle + PI / 2.0).cos() * 2.0);
            velocities.push((angle + PI / 2.0).sin() * 2.0);

            // 颜色 (hue)
            colors.push((i as f32 / count as f32) * 360.0);
        }

        ParticleSystem {
            width,
            height,
            positions,
            velocities,
            colors,
        }
    }

    /// 更新所有粒子位置，返回渲染数据
    #[wasm_bindgen]
    pub fn update(&mut self, mouse_x: f32, mouse_y: f32, mouse_active: bool, dt: f32) -> Vec<f32> {
        let count = self.colors.len();
        let friction = 0.98;
        let mouse_radius = 150.0;
        let mouse_strength = if mouse_active { 800.0 } else { 0.0 };

        for i in 0..count {
            let idx = i * 2;
            let px = self.positions[idx];
            let py = self.positions[idx + 1];

            // 鼠标交互力
            if mouse_active {
                let dx = mouse_x - px;
                let dy = mouse_y - py;
                let dist = (dx * dx + dy * dy).sqrt().max(1.0);

                if dist < mouse_radius {
                    let force = mouse_strength / (dist * dist).max(100.0);
                    self.velocities[idx] += dx / dist * force * dt;
                    self.velocities[idx + 1] += dy / dist * force * dt;
                }
            }

            // 中心引力（轻微）
            let cx = self.width / 2.0 - px;
            let cy = self.height / 2.0 - py;
            let center_dist = (cx * cx + cy * cy).sqrt().max(1.0);
            self.velocities[idx] += cx / center_dist * 20.0 * dt;
            self.velocities[idx + 1] += cy / center_dist * 20.0 * dt;

            // 应用摩擦力
            self.velocities[idx] *= friction;
            self.velocities[idx + 1] *= friction;

            // 更新位置
            self.positions[idx] += self.velocities[idx] * dt;
            self.positions[idx + 1] += self.velocities[idx + 1] * dt;

            // 边界反弹
            if self.positions[idx] < 0.0 {
                self.positions[idx] = 0.0;
                self.velocities[idx] *= -0.8;
            } else if self.positions[idx] > self.width {
                self.positions[idx] = self.width;
                self.velocities[idx] *= -0.8;
            }

            if self.positions[idx + 1] < 0.0 {
                self.positions[idx + 1] = 0.0;
                self.velocities[idx + 1] *= -0.8;
            } else if self.positions[idx + 1] > self.height {
                self.positions[idx + 1] = self.height;
                self.velocities[idx + 1] *= -0.8;
            }

            // 更新颜色（缓慢旋转）
            self.colors[i] = (self.colors[i] + 30.0 * dt) % 360.0;
        }

        // 返回渲染数据: [x, y, hue, x, y, hue, ...]
        let mut result = Vec::with_capacity(count * 3);
        for i in 0..count {
            result.push(self.positions[i * 2]);
            result.push(self.positions[i * 2 + 1]);
            result.push(self.colors[i]);
        }
        result
    }

    #[wasm_bindgen]
    pub fn particle_count(&self) -> usize {
        self.colors.len()
    }
}

/// 图像模糊处理
#[wasm_bindgen]
pub fn blur_image(data: &[u8], width: u32, height: u32, radius: u32) -> Vec<u8> {
    let mut output = data.to_vec();
    let r = radius as i32;

    // 水平模糊
    for y in 0..height {
        for x in 0..width {
            let mut r_sum = 0u32;
            let mut g_sum = 0u32;
            let mut b_sum = 0u32;
            let mut count = 0u32;

            for dx in -r..=r {
                let nx = x as i32 + dx;
                if nx >= 0 && nx < width as i32 {
                    let idx = ((y * width + nx as u32) * 4) as usize;
                    r_sum += data[idx] as u32;
                    g_sum += data[idx + 1] as u32;
                    b_sum += data[idx + 2] as u32;
                    count += 1;
                }
            }

            let idx = ((y * width + x) * 4) as usize;
            output[idx] = (r_sum / count) as u8;
            output[idx + 1] = (g_sum / count) as u8;
            output[idx + 2] = (b_sum / count) as u8;
        }
    }

    // 垂直模糊
    let temp = output.clone();
    for y in 0..height {
        for x in 0..width {
            let mut r_sum = 0u32;
            let mut g_sum = 0u32;
            let mut b_sum = 0u32;
            let mut count = 0u32;

            for dy in -r..=r {
                let ny = y as i32 + dy;
                if ny >= 0 && ny < height as i32 {
                    let idx = ((ny as u32 * width + x) * 4) as usize;
                    r_sum += temp[idx] as u32;
                    g_sum += temp[idx + 1] as u32;
                    b_sum += temp[idx + 2] as u32;
                    count += 1;
                }
            }

            let idx = ((y * width + x) * 4) as usize;
            output[idx] = (r_sum / count) as u8;
            output[idx + 1] = (g_sum / count) as u8;
            output[idx + 2] = (b_sum / count) as u8;
        }
    }

    output
}

/// N-body 引力模拟
#[wasm_bindgen]
pub struct NBodySimulation {
    positions: Vec<f32>,
    velocities: Vec<f32>,
    masses: Vec<f32>,
}

#[wasm_bindgen]
impl NBodySimulation {
    #[wasm_bindgen(constructor)]
    pub fn new(count: usize, width: f32, height: f32) -> NBodySimulation {
        let mut positions = Vec::with_capacity(count * 2);
        let mut velocities = Vec::with_capacity(count * 2);
        let mut masses = Vec::with_capacity(count);

        // 创建一个中心大质量天体
        positions.push(width / 2.0);
        positions.push(height / 2.0);
        velocities.push(0.0);
        velocities.push(0.0);
        masses.push(1000.0);

        // 创建轨道天体
        for i in 1..count {
            let angle = (i as f32 / count as f32) * PI * 2.0;
            let radius = 80.0 + (i as f32 * 3.0) % 250.0;

            positions.push(width / 2.0 + angle.cos() * radius);
            positions.push(height / 2.0 + angle.sin() * radius);

            // 轨道速度
            let orbital_speed = (1000.0 / radius).sqrt() * 1.5;
            velocities.push(-angle.sin() * orbital_speed);
            velocities.push(angle.cos() * orbital_speed);

            masses.push(1.0 + (i as f32 % 5.0));
        }

        NBodySimulation { positions, velocities, masses }
    }

    #[wasm_bindgen]
    pub fn update(&mut self, dt: f32) -> Vec<f32> {
        let count = self.masses.len();
        let g = 50.0;
        let softening = 10.0;

        // 计算所有天体之间的引力
        for i in 0..count {
            let mut ax = 0.0f32;
            let mut ay = 0.0f32;

            let ix = i * 2;
            let px = self.positions[ix];
            let py = self.positions[ix + 1];

            for j in 0..count {
                if i == j { continue; }

                let jx = j * 2;
                let dx = self.positions[jx] - px;
                let dy = self.positions[jx + 1] - py;
                let dist_sq = dx * dx + dy * dy + softening * softening;
                let dist = dist_sq.sqrt();
                let force = g * self.masses[j] / dist_sq;

                ax += force * dx / dist;
                ay += force * dy / dist;
            }

            self.velocities[ix] += ax * dt;
            self.velocities[ix + 1] += ay * dt;
        }

        // 更新位置
        for i in 0..count {
            let ix = i * 2;
            self.positions[ix] += self.velocities[ix] * dt;
            self.positions[ix + 1] += self.velocities[ix + 1] * dt;
        }

        // 返回位置和质量用于渲染
        let mut result = Vec::with_capacity(count * 3);
        for i in 0..count {
            result.push(self.positions[i * 2]);
            result.push(self.positions[i * 2 + 1]);
            result.push(self.masses[i]);
        }
        result
    }

    #[wasm_bindgen]
    pub fn body_count(&self) -> usize {
        self.masses.len()
    }
}

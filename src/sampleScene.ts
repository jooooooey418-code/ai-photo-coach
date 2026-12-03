import type { ShootMode } from './types';

export function drawSampleScene(mode: ShootMode, canvas: HTMLCanvasElement): void {
  canvas.width = 900;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (mode === 'food') drawFood(ctx);
  else if (mode === 'landscape') drawLandscape(ctx);
  else drawPortrait(ctx);
}

function drawFood(ctx: CanvasRenderingContext2D): void {
  const sky = ctx.createLinearGradient(0, 0, 0, 1200);
  sky.addColorStop(0, '#3a2a22');
  sky.addColorStop(1, '#1a120e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 900, 1200);
  const light = ctx.createRadialGradient(700, 80, 20, 700, 120, 220);
  light.addColorStop(0, 'rgba(243, 224, 186, 0.55)');
  light.addColorStop(1, 'rgba(243, 224, 186, 0)');
  ctx.fillStyle = light;
  ctx.fillRect(480, 0, 420, 360);
  ctx.fillStyle = '#d9c7a4';
  ctx.beginPath();
  ctx.ellipse(470, 690, 250, 170, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c4562a';
  ctx.beginPath();
  ctx.ellipse(430, 640, 90, 60, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6e8b4e';
  ctx.beginPath();
  ctx.ellipse(520, 610, 40, 24, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a5a32';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(250, 860);
  ctx.lineTo(360, 760);
  ctx.stroke();
}

function drawLandscape(ctx: CanvasRenderingContext2D): void {
  const sky = ctx.createLinearGradient(0, 0, 0, 700);
  sky.addColorStop(0, '#8ec6e6');
  sky.addColorStop(1, '#d7ecf6');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 900, 620);
  ctx.fillStyle = '#f6e7b2';
  ctx.beginPath();
  ctx.arc(680, 180, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7ea0b8';
  ctx.beginPath();
  ctx.moveTo(40, 620);
  ctx.lineTo(280, 360);
  ctx.lineTo(520, 620);
  ctx.fill();
  ctx.fillStyle = '#5f7d55';
  ctx.fillRect(0, 600, 900, 600);
  ctx.fillStyle = '#c2b49a';
  ctx.beginPath();
  ctx.moveTo(450, 1180);
  ctx.lineTo(560, 760);
  ctx.lineTo(390, 760);
  ctx.fill();
  ctx.fillStyle = '#3e342c';
  ctx.fillRect(800, 430, 16, 220);
  ctx.beginPath();
  ctx.moveTo(808, 430);
  ctx.lineTo(870, 470);
  ctx.lineTo(808, 500);
  ctx.fill();
}

function drawPortrait(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#6d7c86';
  ctx.fillRect(0, 0, 900, 1200);
  const colors = ['#c47b63', '#e6d3a3', '#7f93a3', '#b85c38'];
  for (let i = 0; i < 8; i += 1) {
    ctx.fillStyle = colors[i % colors.length] ?? '#888';
    ctx.fillRect(40 + (i % 4) * 220, 40 + Math.floor(i / 4) * 180, 180, 140);
  }
  ctx.fillStyle = '#243044';
  ctx.beginPath();
  ctx.moveTo(250, 1180);
  ctx.lineTo(360, 760);
  ctx.lineTo(620, 760);
  ctx.lineTo(700, 1180);
  ctx.fill();
  ctx.fillStyle = '#e2b89a';
  ctx.beginPath();
  ctx.ellipse(490, 560, 110, 140, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b241f';
  ctx.beginPath();
  ctx.ellipse(490, 500, 116, 70, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#1d1a17';
  ctx.beginPath();
  ctx.arc(450, 560, 8, 0, Math.PI * 2);
  ctx.arc(530, 560, 8, 0, Math.PI * 2);
  ctx.fill();
}

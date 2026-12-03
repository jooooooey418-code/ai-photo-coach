import { describe, expect, it } from 'vitest';
import { frameCrop } from '../src/frame';
import { applyLook } from '../src/filters';
import { masterButtonLabel, masterFilename, masterPrompt } from '../src/masterShare';

function aspect(sw: number, sh: number): number {
  return sw / sh;
}

describe('4:5 frame crop', () => {
  it('center-crops a square and a landscape frame to 4:5', () => {
    const square = frameCrop(1000, 1000, 1, 'four');
    expect(aspect(square.sw, square.sh)).toBeCloseTo(0.8);
    expect(square.sx).toBeCloseTo((1000 - square.sw) / 2);
    expect(square.sy).toBeCloseTo((1000 - square.sh) / 2);

    const wide = frameCrop(2000, 1000, 1, 'four');
    expect(aspect(wide.sw, wide.sh)).toBeCloseTo(0.8);
    expect(wide.sh).toBeCloseTo(1000);
    expect(wide.sx).toBeCloseTo((2000 - 800) / 2);
  });

  it('trims a tall portrait frame and keeps full sensor when 滿版', () => {
    const tall = frameCrop(900, 1600, 1, 'four');
    expect(aspect(tall.sw, tall.sh)).toBeCloseTo(0.8);
    expect(tall.sw).toBeCloseTo(900);
    expect(tall.sh).toBeCloseTo(1125);
    expect(tall.sy).toBeCloseTo((1600 - 1125) / 2);

    const full = frameCrop(900, 1600, 1, 'full');
    expect(full).toEqual({ sx: 0, sy: 0, sw: 900, sh: 1600 });
  });

  it('applies digital zoom before the 4:5 crop', () => {
    const zoomed = frameCrop(1000, 1000, 2, 'four');
    expect(aspect(zoomed.sw, zoomed.sh)).toBeCloseTo(0.8);
    expect(zoomed.sw).toBeCloseTo(400);
    expect(zoomed.sh).toBeCloseTo(500);
    expect(zoomed.sx).toBeCloseTo(300);
    expect(zoomed.sy).toBeCloseTo(250);
  });
});

describe('local looks', () => {
  it('leaves the original pixels untouched and shifts the three grades', () => {
    const pixels = new Uint8ClampedArray([40, 128, 220, 255]);
    expect(applyLook(pixels, 'original')).toBe(pixels);

    const fuji = applyLook(pixels, 'fuji');
    expect(fuji[2]).toBeGreaterThan(fuji[0] ?? 0);
    expect(fuji[1]).toBeGreaterThan(128);

    const leica = applyLook(pixels, 'leica');
    expect(leica[0]).toBeLessThan(40);
    expect(leica[2]).toBeGreaterThan(220);

    const gold = applyLook(pixels, 'gold');
    expect(gold[0]).toBeGreaterThan(40);
    expect(gold[2]).toBeLessThan(220);
  });
});

describe('master share', () => {
  it('formats the prompt and encodes every choice into the filename', () => {
    const request = {
      styles: ['日系富士', '國家地理金光'],
      ratio: '4:5' as const,
      declutter: true,
      reframe: true,
    };
    expect(masterPrompt(request)).toBe(
      '【小喬大師精修】風格：日系富士、國家地理金光｜比例：4:5｜去雜物：是｜精裁構圖：是',
    );
    expect(masterFilename(request)).toBe('小喬精修_日系富士+國家地理金光_4x5_去雜物_精裁.jpg');
    expect(masterButtonLabel(2)).toBe('傳給小喬（選了 2 種風格）');
    expect(
      masterFilename({ styles: ['萊卡對比'], ratio: '原比例', declutter: false, reframe: false }),
    ).toBe('小喬精修_萊卡對比_full.jpg');
  });
});

export interface MasterStyle {
  code: string;
  label: string;
}

export const MASTER_STYLES: MasterStyle[] = [
  { code: '日系富士', label: '日系富士清透' },
  { code: '國家地理金光', label: '國家地理金光' },
  { code: '萊卡對比', label: '萊卡街拍對比' },
  { code: '韓系奶油', label: '韓系奶油柔光' },
  { code: '電影夜色', label: '電影夜色霓虹' },
  { code: '極簡黑白', label: '極簡黑白紀實' },
];

export const DEFAULT_MASTER_STYLES = ['日系富士', '國家地理金光'];

export interface MasterRequest {
  styles: string[];
  ratio: '4:5' | '原比例';
  declutter: boolean;
  reframe: boolean;
}

export function masterPrompt(request: MasterRequest): string {
  return `【小喬大師精修】風格：${request.styles.join('、')}｜比例：${request.ratio}｜去雜物：${request.declutter ? '是' : '否'}｜精裁構圖：${request.reframe ? '是' : '否'}`;
}

export function masterFilename(request: MasterRequest): string {
  const ratio = request.ratio === '4:5' ? '4x5' : 'full';
  const flags = [request.declutter ? '去雜物' : '', request.reframe ? '精裁' : ''].filter(Boolean);
  const tail = flags.length ? `_${flags.join('_')}` : '';
  return `小喬精修_${request.styles.join('+')}_${ratio}${tail}.jpg`;
}

export function masterButtonLabel(count: number): string {
  return `傳給小喬（選了 ${count} 種風格）`;
}

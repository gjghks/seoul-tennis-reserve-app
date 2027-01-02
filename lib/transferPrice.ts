const MAX_PRICE = 2_147_483_647; // DB integer

interface TransferPrice {
  original_price?: unknown;
  asking_price?: unknown;
  is_free?: unknown;
}

const isPrice = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_PRICE;

/** 양도가는 원가를 넘을 수 없다(DB의 court_transfers_price_not_above_original과 같은 규칙). 문제가 있으면 회원에게 보여줄 이유를, 없으면 null을 돌려준다. */
export function transferPriceError({ original_price, asking_price, is_free }: TransferPrice): string | null {
  const original = original_price ?? 0;
  const asking = is_free === true ? 0 : asking_price ?? 0;
  if (!isPrice(original) || !isPrice(asking)) return '가격을 0원 이상의 숫자로 입력해주세요.';
  if (asking <= original) return null;
  return original === 0 ? '원가를 입력해주세요.' : '양도가는 원가보다 비쌀 수 없습니다.';
}

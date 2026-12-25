/** 특실심사 프롬프트 대분류 카테고리 */
export const CATEGORIES = [
  {
    id: '기재불비',
    label: '기재불비',
    icon: '📋',
    color: '#ef5350',
    description: '출원발명의 기재불비를 검토하는 방법에 관한 프롬프트',
  },
  {
    id: '신규성/진보성',
    label: '신규성/진보성',
    icon: '⚖️',
    color: '#42a5f5',
    description: '출원발명과 비교대상발명 간의 구성대비 방법에 관한 프롬프트',
  },
  {
    id: '고객지향성',
    label: '고객지향성',
    icon: '✍️',
    color: '#66bb6a',
    description: '구성대비 적절성, 출원인이 이해하기 쉬운 의견제출통지서·거절결정서·등록결정서 작성 프롬프트',
  },
];

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);

export function getCategory(id) {
  return CATEGORIES.find((c) => c.id === id) || null;
}

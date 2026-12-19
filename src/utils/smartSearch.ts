import type { Product } from '../types';

/**
 * Bilingual (English + Telugu Romanized + Telugu Unicode + Hindi) kiranam synonym & phonetic groups.
 * Searching any term in a group matches any product containing any other term in that group.
 */
const GROCERY_SYNONYM_GROUPS: string[][] = [
  ['chilli', 'chili', 'mirchi', 'mirch', 'karam', 'kaaram', 'kharam', 'guntur', 'కారం', 'కారప్పొడి', 'మిర్చి', 'लाल मिर्च', 'मिर्च'],
  ['turmeric', 'haldi', 'pasupu', 'paspu', 'పసుపు', 'हल्दी'],
  ['salt', 'uppu', 'namak', 'tata salt', 'iodised', 'ఉప్పు', 'नमक'],
  ['sugar', 'panchadara', 'chekkara', 'cheeni', 'shakkar', 'cane sugar', 'పంచదార', 'చక్కెర', 'चीनी'],
  ['jaggery', 'bellam', 'gud', 'gur', 'బెల్లం', 'गुड़'],
  ['rice', 'biyyam', 'biyam', 'chawal', 'sona masoori', 'basmati', 'annam', 'బియ్యం', 'సోనా మసూరి', 'चावल'],
  ['toor', 'arhar', 'kandi', 'kandi pappu', 'kandipappu', 'pappu', 'dal', 'lentil', 'కందిపప్పు', 'పప్పు', 'दाल', 'तूर दाल'],
  ['moong', 'pesara', 'pesarapappu', 'pesarlu', 'yellow dal', 'pappu', 'పెసరపప్పు', 'मूंग दाल'],
  ['chana', 'senaga', 'senagapappu', 'sanagapappu', 'bengal gram', 'pappu', 'శనగపప్పు', 'चना दाल'],
  ['urad', 'minapa', 'minapappu', 'minumulu', 'black gram', 'మినప్పప్పు', 'उड़द दाल'],
  ['wheat', 'atta', 'aata', 'chakki', 'flour', 'pindi', 'godhuma', 'godhumapindi', 'గోధుమ పిండి', 'పిండి', 'आटा'],
  ['oil', 'nune', 'noone', 'tel', 'sunflower', 'groundnut', 'cooking oil', 'నూనె', 'तेल'],
  ['ghee', 'neyyi', 'neyi', 'desi ghee', 'నెయ్యి', 'घी'],
  ['tomato', 'tomatoes', 'tamata', 'tamatar', 'టమాటా', 'టమోటా', 'टमाटर'],
  ['onion', 'onions', 'ullipaya', 'ulligadda', 'erragadda', 'pyaz', 'kanda', 'ఉల్లిపాయ', 'ఉల్లిగడ్డ', 'प्याज'],
  ['potato', 'potatoes', 'bangaladumpa', 'bangala dumpa', 'aloo', 'alu', 'urugadda', 'బంగాళాదుంప', 'आलू'],
  ['spinach', 'palak', 'palakura', 'pala kura', 'greens', 'పాలకూర', 'पालक'],
  ['milk', 'paalu', 'palu', 'doodh', 'cow milk', 'whole milk', 'పాలు', 'दूध'],
  ['curd', 'dahi', 'perugu', 'yogurt', 'yoghurt', 'పెరుగు', 'दही'],
  ['egg', 'eggs', 'guddu', 'gudlu', 'kodi gudlu', 'anda', 'గుడ్లు', 'కోడిగుడ్లు', 'अंडा'],
  ['butter', 'venna', 'makhan', 'amul', 'వెన్న', 'मक्खन'],
  ['bread', 'loaf', 'double roti', 'రొట్టె', 'ब्रेड'],
  ['tea', 'chai', 'teapodi', 'tea powder', 'chayapatti', 'టీ', 'టీ పొడి', 'चाय'],
  ['coffee', 'kapi', 'kaapi', 'కాఫీ'],
  ['biscuit', 'biscuits', 'cookies', 'digestive', 'marie', 'బిస్కెట్', 'బిస్కెట్లు', 'बिस्कुट'],
  ['almond', 'almonds', 'badam', 'బాదం', 'बादाम'],
  ['cashew', 'cashews', 'jeedipappu', 'kaju', 'జీడిపప్పు', 'काजू'],
  ['garlic', 'vellulli', 'ellipaya', 'lahsun', 'వెల్లుల్లి', 'लहसुन'],
  ['ginger', 'allam', 'adrak', 'అల్లం', 'अदरक'],
  ['cumin', 'jeera', 'jeelakarra', 'జీలకర్ర', 'जीरा'],
  ['mustard', 'aavalu', 'avalu', 'rai', 'ఆవాలు', 'राई'],
  ['coriander', 'dhaniya', 'dhaniyalu', 'kothimeera', 'ధనియాలు', 'కొత్తిమీర', 'धनिया'],
  ['tamarind', 'chintapandu', 'imli', 'చింతపండు', 'इमली'],
  ['coconut', 'kobbari', 'nariyal', 'కొబ్బరి', 'नारियल'],
  ['peanut', 'peanuts', 'palli', 'pallilu', 'verusenaga', 'moongfali', 'పల్లీలు', 'వేరుశనగ', 'मूंगफली'],
  ['soap', 'sabbu', 'sabu', 'dishwash', 'dish wash', 'utensil', 'vim', 'సబ్బు', 'డిష్ వాష్', 'साबुन'],
  ['detergent', 'washing powder', 'surf', 'matic', 'laundry', 'డిటర్జెంట్', 'సర్ఫ్', 'डिटर्जेंट'],
  ['banana', 'bananas', 'arati', 'aratipandu', 'kela', 'అరటిపండు', 'केला'],
  ['apple', 'apples', 'seb', 'ఆపిల్', 'सेब'],
  ['lemon', 'lemons', 'nimmakaya', 'nimbu', 'నిమ్మకాయ', 'नींबू'],
  ['poha', 'atukulu', 'avalakki', 'అటుకులు', 'पोहा'],
  ['rava', 'suji', 'sooji', 'ravva', 'semolina', 'రవ్వ', 'सूजी'],
  ['vermicelli', 'semiya', 'seviyan', 'సేమియా'],
];

/** Normalize Romanized Indian words so minor spelling variations like kaaram/karam, paalu/palu match seamlessly */
function phoneticNormalize(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/sh/g, 's')
    .replace(/[^a-z0-9\u0C00-\u0C7F\u0900-\u097F\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistanceAtMostOneOrTwo(a: string, b: string): boolean {
  if (a === b) return true;
  const maxDist = a.length >= 6 && b.length >= 6 ? 2 : a.length >= 4 && b.length >= 4 ? 1 : 0;
  if (maxDist === 0) return false;
  if (Math.abs(a.length - b.length) > maxDist) return false;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[b.length] <= maxDist;
}

/** Expand a search token into all equivalent multilingual & phonetic terms */
function expandToken(token: string): string[] {
  const normToken = phoneticNormalize(token);
  const results = new Set<string>([token.toLowerCase(), normToken]);

  for (const group of GROCERY_SYNONYM_GROUPS) {
    const matched = group.some((term) => {
      const lowerTerm = term.toLowerCase();
      const normTerm = phoneticNormalize(term);
      return (
        lowerTerm === token.toLowerCase() ||
        normTerm === normToken ||
        (normToken.length >= 3 && (normTerm.includes(normToken) || normToken.includes(normTerm))) ||
        editDistanceAtMostOneOrTwo(normToken, normTerm)
      );
    });
    if (matched) {
      for (const term of group) {
        results.add(term.toLowerCase());
        results.add(phoneticNormalize(term));
      }
    }
  }

  return Array.from(results).filter(Boolean);
}

export function productMatchesSearch(product: Product, rawQuery: string): boolean {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return true;

  const searchableRaw = `${product.name} ${product.category} ${product.unit} ${product.description ?? ''}`.toLowerCase();
  const searchableNorm = phoneticNormalize(searchableRaw);
  const searchableWords = searchableNorm.split(' ').filter(Boolean);

  // Direct substring match
  if (searchableRaw.includes(trimmed) || searchableNorm.includes(phoneticNormalize(trimmed))) {
    return true;
  }

  // Split multi-word query (e.g., "kandi pappu" or "red karam") and check if any or all tokens match
  const queryTokens = trimmed.split(/\s+/).filter(Boolean);

  return queryTokens.every((token) => {
    const candidates = expandToken(token);
    return candidates.some((cand) => {
      if (searchableRaw.includes(cand) || searchableNorm.includes(cand)) {
        return true;
      }
      if (cand.length >= 4) {
        return searchableWords.some((w) => editDistanceAtMostOneOrTwo(cand, w));
      }
      return false;
    });
  });
}

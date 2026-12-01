const ALCOHOL_NAME_TOKENS = new Set([
  "beer",
  "lager",
  "ale",
  "stout",
  "cider",
  "wine",
  "prosecco",
  "champagne",
  "vodka",
  "whiskey",
  "whisky",
  "gin",
  "rum",
  "tequila",
  "liqueur",
  "brandy",
  "schnapps",
  "spirits",
  "pálinka",
  "palinka",
  "sör",
  "bor",
  "pezsgő",
]);

/**
 * Conservative classifier used only to migrate products out of the old
 * combined drinks category. Exact word matching avoids false positives such as
 * "ginger beer" matching on "gin" (it still matches correctly on "beer").
 */
export function isAlcoholProductName(name: string): boolean {
  const words = name.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u);
  // Ginger ale/beer is commonly a soft drink; leave ambiguous products where
  // they are rather than moving them automatically.
  if (words.includes("ginger") && (words.includes("ale") || words.includes("beer"))) {
    return false;
  }
  return words.some((word) => ALCOHOL_NAME_TOKENS.has(word));
}

const CATEGORY_PHRASES: [RegExp, string][] = [
  // Alcohol
  [/\b(red|white|rose)\s+wine\b/i, "cat-alcohol"],
  // Household
  [/\b(toilet\s+paper|kitchen\s+towels?|paper\s+towels?|cling\s+film|bin\s+bags?|garbage\s+bags?|refuse\s+sacks?|laundry\s+(capsules?|detergent|liquid|powder)|washing\s+(capsules?|liquid|powder)|fabric\s+softener|dish\s*washer|screen\s*wash)\b/i, "cat-household"],
  // Personal Care
  [/\b(baby\s+wipes?|nappy\s+pants?|baby\s+pants?|shower\s+gel|body\s+wash|mouth\s*wash|hand\s+wash|cotton\s+wool)\b/i, "cat-personal"],
  // Frozen
  [/\b(ice\s+cream|fish\s+fingers?)\b/i, "cat-frozen"],
  // Bakery
  [/\b(sourdough|pitta\s+bread|tiger\s+bread|crusty\s+roll|hot\s+dog\s+rolls?|butter\s+croissants?|croissants?)\b/i, "cat-bakery"],
  // Snacks
  [/\b(tortilla\s+chips?|potato\s+crisps?|cereal\s+bar|protein\s+bar|chocolate\s+(bar|lollies|lollipops?)|milk\s+chocolate)\b/i, "cat-snacks"],
  // Dairy
  [/\b(cottage\s+cheese|sour\s+cream|cream\s+cheese|egg\s+whites?|greek\s+style\s+yog|greek\s+yog|liquid\s+egg)\b/i, "cat-dairy"],
  // Pantry
  [/\b(peanut\s+butter|olive\s+oil|sunflower\s+oil|vegetable\s+oil|tomato\s+(sauce|puree|paste)|chopped\s+tomatoes|pasta\s+sauce|recipe\s+mix|fajita\s+mix|chicken\s+seasoning|baking\s+powder)\b/i, "cat-pantry"],

  // Drinks
  [/\b(sparkling\s+water|still\s+water|spring\s+water|fruit\s+juice|orange\s+juice|apple\s+juice|energy\s+drink|soft\s+drink)\b/i, "cat-drinks"],
];

const CATEGORY_WORD_MAP: Record<string, string[]> = {
  "cat-household": [
    "bleach", "detergent", "cleaner", "cleaning", "sponge", "sponges", "disinfectant",
    "foil", "refuse", "anticalc", "descaler", "airfreshener", "freshener", "duster",
    "fehérítő", "feherito", "mosószer", "mososzer", "tisztítószer", "öblítő", "szivacs",
    "alufólia", "alufolia", "szemeteszsák", "mosogató"
  ],
  "cat-personal": [
    "shampoo", "conditioner", "toothpaste", "toothbrush", "deodorant", "roll-on", "razor",
    "nappies", "nappy", "wipes", "tampon", "tampons", "pads", "pantyliners", "skincare",
    "sunscreen", "lotion", "creatine", "collagen", "vitamin", "vitamins",
    "szappan", "sampon", "fogkrém", "fogkrem", "fogkefe", "dezodor", "borotva", "pelenka", "törlőkendő"
  ],
  "cat-frozen": [
    "frozen", "fagyasztott", "jégkrém", "jegkrem", "gelato", "popsicle"
  ],
  "cat-dairy": [
    "milk", "tej", "butter", "vaj", "cheese", "sajt", "cheddar", "mozzarella", "gouda",
    "parmesan", "feta", "brie", "yogurt", "yoghurt", "joghurt", "cream", "tejszín",
    "tejszin", "egg", "eggs", "tojás", "tojas", "quark", "túró", "turo", "kefir",
    "tejföl", "tejfol", "mascarpone", "ricotta", "ghee", "parmigiano", "halloumi",
    "dairy", "uht"
  ],
  "cat-meat": [
    "chicken", "csirke", "beef", "marha", "pork", "sertés", "sertes", "bacon", "turkey",
    "pulyka", "salmon", "lazac", "ham", "sonka", "sausage", "sausages", "kolbász",
    "kolbasz", "virsli", "steak", "steaks", "lamb", "bárány", "mince", "darált",
    "fillet", "fillets", "filé", "tuna", "tonhal", "fish", "hal", "cod", "prawns",
    "shrimp", "meat", "hús", "hus", "duck", "kacsa", "salami", "szalámi", "ribs",
    "prosciutto", "chorizo", "meatballs"
  ],
  "cat-produce": [
    "apple", "apples", "alma", "banana", "bananas", "banán", "banan", "tomato", "tomatoes",
    "paradicsom", "potato", "potatoes", "burgonya", "krumpli", "onion", "onions", "hagyma",
    "carrot", "carrots", "répa", "repa", "sárgarépa", "salad", "saláta", "lettuce", "butterhead",
    "cucumber", "uborka", "spinach", "spenót", "pepper", "peppers", "paprika", "avocado",
    "avocados", "lemon", "lemons", "citrom", "lime", "limes", "orange", "oranges", "narancs",
    "berry", "berries", "strawberry", "strawberries", "eper", "raspberry", "raspberries",
    "málna", "blueberry", "blueberries", "áfonya", "grapes", "szőlő", "mushroom", "mushrooms",
    "gomba", "garlic", "fokhagyma", "ginger", "gyömbér", "broccoli", "brokkoli", "cauliflower",
    "courgette", "zucchini", "cukkini", "pear", "pears", "körte", "plum", "plums", "szilva",
    "watermelon", "melon", "dinnye", "squash", "pumpkin", "cabbage", "káposzta", "celery",
    "zeller", "kiwi", "mango", "pineapple", "ananász", "fruit", "vegetable", "veggie",
    "zöldség", "gyümölcs", "rooster", "peelers", "clementines", "satsumas", "nectarines", "peaches"
  ],
  "cat-bakery": [
    "bread", "kenyér", "kenyer", "toast", "roll", "rolls", "zsemle", "kifli", "baguette",
    "croissant", "croissants", "bun", "buns", "pita", "bagel", "bagels", "wrap", "wraps",
    "loaf", "brioche", "crumpet", "scone", "scones", "muffin", "muffins", "donut", "donuts",
    "doughnut", "fánk", "brennans", "baguettes", "ciabatta"
  ],
  "cat-drinks": [
    "water", "víz", "viz", "ásványvíz", "sparkling", "juice", "juices", "gyümölcslé",
    "soda", "cola", "coke", "pepsi", "fanta", "sprite", "lemonade", "coffee", "kávé",
    "tea", "drink", "drinks", "smoothie", "syrup", "szörp", "tonic"
  ],
  "cat-snacks": [
    "chocolate", "csokoládé", "csoki", "biscuit", "biscuits", "keksz", "cookie", "cookies",
    "chips", "crisps", "wafer", "wafers", "ostya", "candy", "candies", "cukorka", "sweets",
    "popcorn", "snack", "snacks", "pretzel", "pretzels", "crackers", "lollies", "lollipop",
    "pudding", "pud", "sundae", "cake", "cakes", "tortilla"
  ],
  "cat-pantry": [
    "pasta", "tészta", "spaghetti", "spagetti", "fusilli", "penne", "macaroni", "makaróni",
    "rice", "rizs", "flour", "liszt", "sugar", "cukor", "oil", "olaj", "sauce", "sauces",
    "szósz", "passata", "pesto", "ketchup", "mustard", "mustár", "mayo", "mayonnaise",
    "vinegar", "ecet", "spice", "spices", "fűszer", "salt", "só", "pepper", "seasoning",
    "oregano", "basil", "canned", "beans", "bab", "chickpeas", "lentils", "lencse", "corn",
    "soup", "soups", "leves", "stock", "cereal", "cereals", "oats", "oatmeal", "muesli",
    "granola", "honey", "méz", "jam", "lekvár", "yeast", "noodles", "noodle", "grinder"
  ],
};

/**
 * Heuristically infers the category ID for a given product or receipt line item.
 * Returns null if no specific category can be confidently determined.
 */
export function inferProductCategory(name: string | null | undefined): string | null {
  if (!name || typeof name !== "string") return null;
  const trimmed = name.trim();
  if (!trimmed) return null;

  // 1. Check alcohol
  if (isAlcoholProductName(trimmed)) {
    return "cat-alcohol";
  }

  // 2. Check multi-word phrase patterns
  for (const [pattern, categoryId] of CATEGORY_PHRASES) {
    if (pattern.test(trimmed)) {
      return categoryId;
    }
  }

  // 3. Check individual words against categorized dictionary
  const words = trimmed.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length === 0) return null;

  for (const [categoryId, keywords] of Object.entries(CATEGORY_WORD_MAP)) {
    for (const word of words) {
      if (keywords.includes(word)) {
        return categoryId;
      }
    }
  }

  return null;
}

/**
 * Checks whether a line item or product represents a container deposit scheme charge or refund
 * (e.g. Ireland DRS, German Pfand, Hungarian Betétdíj) rather than an actual grocery product.
 */
export function isDepositItem(text: string | null | undefined): boolean {
  if (!text || typeof text !== "string") return false;
  return /\b(deposit(\s*(return\s*scheme|charge|fee|refund))?|drs(\s*deposit)?)\b|pfand|betétdíj|betetdij/i.test(
    text
  );
}


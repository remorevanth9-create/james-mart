import type { ImageKey, Product, ProductCategory } from '../types';

export interface StarterProductSeed {
  id: string;
  name: string;
  category: ProductCategory;
  unit: string;
  price: number;
  mrp: number;
  stock: number;
  imageKey: ImageKey;
  description: string;
  isActive: boolean;
}

export const STARTER_CATALOG: StarterProductSeed[] = [
  // Staples & Grains (Kiranam Essentials)
  {
    id: 'fb_sona_masoori',
    name: 'Sona Masoori Aged Rice',
    category: 'Staples & Grains',
    unit: '5 kg',
    price: 345,
    mrp: 390,
    stock: 25,
    imageKey: 'staples_grains',
    description: 'Lightweight, aromatic aged Sona Masoori rice for daily meals.',
    isActive: true,
  },
  {
    id: 'fb_toor_dal',
    name: 'Unpolished Toor Dal (Arhar)',
    category: 'Staples & Grains',
    unit: '1 kg',
    price: 168,
    mrp: 195,
    stock: 30,
    imageKey: 'staples_grains',
    description: 'Farm-sourced unpolished split pigeon peas, cooks soft and rich.',
    isActive: true,
  },
  {
    id: 'fb_moong_dal',
    name: 'Yellow Moong Dal',
    category: 'Staples & Grains',
    unit: '1 kg',
    price: 145,
    mrp: 170,
    stock: 22,
    imageKey: 'staples_grains',
    description: 'Clean, protein-rich split yellow moong dal.',
    isActive: true,
  },
  {
    id: 'fb_chana_dal',
    name: 'Desi Chana Dal',
    category: 'Staples & Grains',
    unit: '500 g',
    price: 64,
    mrp: 75,
    stock: 26,
    imageKey: 'staples_grains',
    description: 'Nutty, bold-grain Bengal gram split dal.',
    isActive: true,
  },
  {
    id: 'fb_atta',
    name: 'Whole Wheat Chakki Atta',
    category: 'Staples & Grains',
    unit: '5 kg',
    price: 245,
    mrp: 280,
    stock: 20,
    imageKey: 'staples_grains',
    description: 'Stone-ground MP wheat flour for soft rotis and chapatis.',
    isActive: true,
  },
  {
    id: 'fb_oil',
    name: 'Refined Sunflower Cooking Oil',
    category: 'Staples & Grains',
    unit: '1 L',
    price: 148,
    mrp: 175,
    stock: 32,
    imageKey: 'staples_grains',
    description: 'Light, everyday cooking oil fortified with Vitamin A & D.',
    isActive: true,
  },
  {
    id: 'fb_salt',
    name: 'Iodised Crystal Table Salt',
    category: 'Staples & Grains',
    unit: '1 kg',
    price: 28,
    mrp: 30,
    stock: 45,
    imageKey: 'staples_grains',
    description: 'Free-flowing vacuum-evaporated iodised salt.',
    isActive: true,
  },
  {
    id: 'fb_sugar',
    name: 'Pure White Cane Sugar',
    category: 'Staples & Grains',
    unit: '1 kg',
    price: 52,
    mrp: 60,
    stock: 40,
    imageKey: 'staples_grains',
    description: 'Sulphur-free fine grain white sugar crystals.',
    isActive: true,
  },
  {
    id: 'fb_turmeric',
    name: 'Pure Haldi (Turmeric Powder)',
    category: 'Staples & Grains',
    unit: '200 g',
    price: 58,
    mrp: 70,
    stock: 28,
    imageKey: 'staples_grains',
    description: 'High-curcumin aromatic turmeric ground fresh.',
    isActive: true,
  },
  {
    id: 'fb_chilli',
    name: 'Guntur Red Chilli Powder',
    category: 'Staples & Grains',
    unit: '200 g',
    price: 76,
    mrp: 90,
    stock: 25,
    imageKey: 'staples_grains',
    description: 'Vibrant red spicy chilli powder for curries and tadka.',
    isActive: true,
  },

  // Fruits & Vegetables
  {
    id: 'fb_tomatoes',
    name: 'Farm Fresh Desi Tomatoes',
    category: 'Fruits & Vegetables',
    unit: '500 g',
    price: 32,
    mrp: 40,
    stock: 30,
    imageKey: 'fruits_veg',
    description: 'Ripe juicy red tomatoes picked fresh every morning.',
    isActive: true,
  },
  {
    id: 'fb_onions',
    name: 'Nashik Red Onions',
    category: 'Fruits & Vegetables',
    unit: '1 kg',
    price: 46,
    mrp: 55,
    stock: 38,
    imageKey: 'fruits_veg',
    description: 'Firm, medium-sized crisp red cooking onions.',
    isActive: true,
  },
  {
    id: 'fb_potatoes',
    name: 'Fresh Table Potatoes',
    category: 'Fruits & Vegetables',
    unit: '1 kg',
    price: 38,
    mrp: 45,
    stock: 35,
    imageKey: 'fruits_veg',
    description: 'Clean, thin-skinned everyday potatoes.',
    isActive: true,
  },
  {
    id: 'fb_spinach',
    name: 'Fresh Green Palak (Spinach)',
    category: 'Fruits & Vegetables',
    unit: '250 g',
    price: 25,
    mrp: 32,
    stock: 18,
    imageKey: 'fruits_veg',
    description: 'Tender leafy green spinach bunch.',
    isActive: true,
  },

  // Dairy, Bread & Eggs
  {
    id: 'fb_milk',
    name: 'Fresh Farm Whole Milk',
    category: 'Dairy, Bread & Eggs',
    unit: '1 L',
    price: 66,
    mrp: 70,
    stock: 36,
    imageKey: 'dairy_bakery',
    description: 'Pure pasteurized whole cow milk delivered fresh every dawn.',
    isActive: true,
  },
  {
    id: 'fb_curd',
    name: 'Thick Farm Set Curd (Dahi)',
    category: 'Dairy, Bread & Eggs',
    unit: '400 g',
    price: 42,
    mrp: 48,
    stock: 24,
    imageKey: 'dairy_bakery',
    description: 'Creamy homemade-style probiotic curd cup.',
    isActive: true,
  },
  {
    id: 'fb_eggs',
    name: 'Free-Range Brown Eggs',
    category: 'Dairy, Bread & Eggs',
    unit: '6 pcs',
    price: 54,
    mrp: 65,
    stock: 24,
    imageKey: 'dairy_bakery',
    description: 'Protein-rich brown farm eggs.',
    isActive: true,
  },
  {
    id: 'fb_butter',
    name: 'Salted Table Butter',
    category: 'Dairy, Bread & Eggs',
    unit: '100 g',
    price: 58,
    mrp: 62,
    stock: 20,
    imageKey: 'dairy_bakery',
    description: 'Classic creamy salted dairy butter.',
    isActive: true,
  },
  {
    id: 'fb_bread',
    name: 'Whole Wheat Sandwich Bread',
    category: 'Dairy, Bread & Eggs',
    unit: '400 g',
    price: 48,
    mrp: 55,
    stock: 16,
    imageKey: 'dairy_bakery',
    description: 'Soft daily-baked brown bread loaf.',
    isActive: true,
  },

  // Snacks & Drinks
  {
    id: 'fb_tea',
    name: 'Assam Strong CTC Tea Powder',
    category: 'Snacks & Drinks',
    unit: '250 g',
    price: 115,
    mrp: 135,
    stock: 22,
    imageKey: 'snacks_beverages',
    description: 'Rich malty Assam tea dust for morning chai.',
    isActive: true,
  },
  {
    id: 'fb_biscuits',
    name: 'Multigrain Digestive Biscuits',
    category: 'Snacks & Drinks',
    unit: '250 g',
    price: 45,
    mrp: 55,
    stock: 30,
    imageKey: 'snacks_beverages',
    description: 'Crisp tea-time whole wheat biscuits.',
    isActive: true,
  },
  {
    id: 'fb_almonds',
    name: 'California Roasted Almonds',
    category: 'Snacks & Drinks',
    unit: '200 g',
    price: 210,
    mrp: 250,
    stock: 15,
    imageKey: 'snacks_beverages',
    description: 'Crunchy whole almonds packed fresh.',
    isActive: true,
  },

  // Household & Care
  {
    id: 'fb_dishwash',
    name: 'Lemon Dishwash Liquid Gel',
    category: 'Household & Care',
    unit: '500 ml',
    price: 108,
    mrp: 125,
    stock: 21,
    imageKey: 'household_care',
    description: 'Concentrated lemon grease-cutter for utensils.',
    isActive: true,
  },
  {
    id: 'fb_detergent',
    name: 'Daily Wash Detergent Powder',
    category: 'Household & Care',
    unit: '1 kg',
    price: 195,
    mrp: 230,
    stock: 19,
    imageKey: 'household_care',
    description: 'Deep-clean laundry powder for bucket and machine wash.',
    isActive: true,
  },
];

export function starterCatalogAsProducts(): Product[] {
  return STARTER_CATALOG.map((item) => ({ ...item }));
}

export function generateSampleKiranamCsv(): string {
  const header = ['ID', 'Name', 'Category', 'Unit', 'Price', 'MRP', 'Stock', 'Active', 'ImageURL', 'Description'];
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = STARTER_CATALOG.map((p) =>
    [p.id, p.name, p.category, p.unit, p.price, p.mrp, p.stock, 'TRUE', '', p.description]
      .map(escape)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

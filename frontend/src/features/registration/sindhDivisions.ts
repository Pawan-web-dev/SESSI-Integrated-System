/** The six administrative divisions of Sindh and the districts in each (used to make the district choice easier). */
export const SINDH_DIVISIONS: Record<string, string[]> = {
  Karachi: ['Karachi Central', 'Karachi East', 'Karachi South', 'Karachi West', 'Keamari', 'Korangi', 'Malir'],
  Hyderabad: ['Badin', 'Dadu', 'Hyderabad', 'Jamshoro', 'Matiari', 'Sujawal', 'Tando Allahyar', 'Tando Muhammad Khan', 'Thatta'],
  Mirpurkhas: ['Mirpurkhas', 'Tharparkar', 'Umerkot'],
  'Shaheed Benazirabad': ['Naushahro Feroze', 'Sanghar', 'Shaheed Benazirabad'],
  Sukkur: ['Ghotki', 'Khairpur', 'Sukkur'],
  Larkana: ['Jacobabad', 'Kamber Shahdadkot', 'Kashmore', 'Larkana', 'Shikarpur'],
};

export const DIVISION_NAMES = Object.keys(SINDH_DIVISIONS);

export const divisionOf = (district: string): string => DIVISION_NAMES.find((d) => SINDH_DIVISIONS[d].includes(district)) ?? '';

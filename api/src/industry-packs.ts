export type StarterServiceItem = {
  name: string
  category: string
  kind: 'SERVICE' | 'PRODUCT'
  description: string
  unit: string
  sku?: string
  isbn?: string
  publisher?: string
  subcategory?: string
  supplierName?: string
  supplierSku?: string
  costPrice?: number
  imageUrl?: string
  gradeLevel?: string
  variant?: string
  barcode?: string
  defaultPrice?: number
}

export type StarterQuoteTemplate = {
  name: string
  description: string
  workflow: string
  lineItems: Array<{ description: string; unit: string }>
  defaultNotes: string
  defaultTerms: string
}

export type IndustryPack = { services: StarterServiceItem[]; templates: StarterQuoteTemplate[] }

export type IndustryPackDefinition = IndustryPack & { slug: string; name: string; matchKeywords: string[] }

const packMetadata: Array<{ slug: string; name: string; matchKeywords: string[] }> = [
  { slug: 'handyman', name: 'Handyman / home repair', matchKeywords: ['handyman', 'home repair'] },
  { slug: 'plumbing', name: 'Plumbing', matchKeywords: ['plumb'] },
  { slug: 'electrical', name: 'Electrical', matchKeywords: ['electric'] },
  { slug: 'cleaning', name: 'Cleaning & maintenance', matchKeywords: ['clean'] },
  { slug: 'construction', name: 'Construction & contracting', matchKeywords: ['construction', 'contract'] },
  { slug: 'retail', name: 'Retail & product sales', matchKeywords: ['retail', 'product'] },
  { slug: 'bookshop', name: 'Bookshop / Stationery', matchKeywords: ['book', 'stationery', 'bookshop'] },
  { slug: 'hardware', name: 'Hardware Store', matchKeywords: ['hardware', 'ironmonger'] },
  { slug: 'pharmacy', name: 'Pharmacy / Chemist', matchKeywords: ['pharm', 'chemist', 'drug'] },
  { slug: 'restaurant', name: 'Restaurant / Catering', matchKeywords: ['restaurant', 'cater', 'food', 'cafe'] },
  { slug: 'auto_repair', name: 'Auto Repair / Garage', matchKeywords: ['auto', 'garage', 'mechanic', 'car repair'] },
  { slug: 'salon', name: 'Salon / Barbershop', matchKeywords: ['salon', 'barber', 'beauty'] },
  { slug: 'tailoring', name: 'Tailoring / Fashion', matchKeywords: ['tailor', 'fashion', 'sew'] },
  { slug: 'printing', name: 'Printing Services', matchKeywords: ['print'] },
  { slug: 'events', name: 'Event Planning', matchKeywords: ['event', 'wedding'] },
  { slug: 'photography', name: 'Photography', matchKeywords: ['photo'] },
  // Buyer-side institutions. These unlock the institutional procurement modules
  // (requisitions, budgets, approvals) instead of supplier service packs.
  { slug: 'government', name: 'Government / Public agency', matchKeywords: ['government', 'ministry', 'agency', 'county', 'public sector'] },
  { slug: 'ngo', name: 'NGO / Non-profit', matchKeywords: ['ngo', 'non-profit', 'nonprofit', 'charity', 'foundation'] },
  { slug: 'university', name: 'University / College', matchKeywords: ['university', 'college', 'tertiary', 'campus'] },
  { slug: 'school', name: 'School / Academy', matchKeywords: ['school', 'academy', 'education institution'] },
  { slug: 'hospital', name: 'Hospital / Health facility', matchKeywords: ['hospital', 'clinic', 'health facility', 'medical centre'] },
]

const commonTerms = 'Pricing covers only the work listed. Any additional work will be quoted for approval before it begins.'

const packs: Record<string, IndustryPack> = {
  handyman: {
    services: [
      { name: 'Call-out and assessment', category: 'Visit & diagnosis', kind: 'SERVICE', description: 'Travel to site and assess the requested work.', unit: 'visit' },
      { name: 'Repair labour', category: 'Labour', kind: 'SERVICE', description: 'Handyman labour on site.', unit: 'hour' },
      { name: 'Installation labour', category: 'Labour', kind: 'SERVICE', description: 'Installation work at the customer site.', unit: 'hour' },
      { name: 'Materials and fittings', category: 'Materials', kind: 'PRODUCT', description: 'Materials required for the approved work.', unit: 'item' },
      { name: 'Removal and disposal', category: 'Finishing & disposal', kind: 'SERVICE', description: 'Removal and disposal of agreed waste.', unit: 'job' },
    ],
    templates: [
      { name: 'Repair visit', description: 'Assess the issue, then price the agreed repair.', workflow: 'VISIT_AND_REPAIR', lineItems: [{ description: 'Call-out and assessment', unit: 'visit' }, { description: 'Repair labour', unit: 'hour' }, { description: 'Materials and fittings', unit: 'item' }], defaultNotes: 'Final materials and work are confirmed after the site assessment.', defaultTerms: commonTerms },
      { name: 'Installation project', description: 'Price installation work, materials, and finishing.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Installation labour', unit: 'hour' }, { description: 'Materials and fittings', unit: 'item' }, { description: 'Removal and disposal', unit: 'job' }], defaultNotes: 'Confirm measurements and access before work starts.', defaultTerms: commonTerms },
    ],
  },
  plumbing: {
    services: [
      { name: 'Plumbing call-out', category: 'Visit & diagnosis', kind: 'SERVICE', description: 'Attend site and inspect the plumbing issue.', unit: 'visit' },
      { name: 'Leak or blockage repair', category: 'Repairs', kind: 'SERVICE', description: 'Labour to repair a leak or clear a blockage.', unit: 'hour' },
      { name: 'Pipework installation', category: 'Installation', kind: 'SERVICE', description: 'Install or replace pipework.', unit: 'hour' },
      { name: 'Plumbing parts', category: 'Materials', kind: 'PRODUCT', description: 'Pipes, fittings, valves, and other parts.', unit: 'item' },
      { name: 'Water system check', category: 'Inspection', kind: 'SERVICE', description: 'Check the completed work for leaks and operation.', unit: 'job' },
    ],
    templates: [
      { name: 'Plumbing repair visit', description: 'Diagnose and quote a repair with parts.', workflow: 'VISIT_AND_REPAIR', lineItems: [{ description: 'Plumbing call-out', unit: 'visit' }, { description: 'Leak or blockage repair', unit: 'hour' }, { description: 'Plumbing parts', unit: 'item' }], defaultNotes: 'Parts are confirmed after inspection.', defaultTerms: commonTerms },
      { name: 'Pipework installation', description: 'Price labour, pipework, and system checks.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Pipework installation', unit: 'hour' }, { description: 'Plumbing parts', unit: 'item' }, { description: 'Water system check', unit: 'job' }], defaultNotes: 'Customer access to the work area is required.', defaultTerms: commonTerms },
    ],
  },
  electrical: {
    services: [
      { name: 'Electrical call-out', category: 'Visit & diagnosis', kind: 'SERVICE', description: 'Attend site and assess the electrical request.', unit: 'visit' },
      { name: 'Electrical fault finding', category: 'Inspection', kind: 'SERVICE', description: 'Trace and diagnose an electrical fault.', unit: 'hour' },
      { name: 'Electrical installation labour', category: 'Labour', kind: 'SERVICE', description: 'Installation or repair labour.', unit: 'hour' },
      { name: 'Electrical parts and fittings', category: 'Materials', kind: 'PRODUCT', description: 'Cables, fittings, switches, and parts.', unit: 'item' },
      { name: 'Testing and handover', category: 'Inspection', kind: 'SERVICE', description: 'Test the completed work and hand it over.', unit: 'job' },
    ],
    templates: [
      { name: 'Electrical service visit', description: 'Assess a fault, then price labour and parts.', workflow: 'VISIT_AND_REPAIR', lineItems: [{ description: 'Electrical call-out', unit: 'visit' }, { description: 'Electrical fault finding', unit: 'hour' }, { description: 'Electrical parts and fittings', unit: 'item' }], defaultNotes: 'The scope is confirmed after testing the reported issue.', defaultTerms: commonTerms },
      { name: 'Electrical installation', description: 'Price installation labour, fittings, and testing.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Electrical installation labour', unit: 'hour' }, { description: 'Electrical parts and fittings', unit: 'item' }, { description: 'Testing and handover', unit: 'job' }], defaultNotes: 'Customer access to the work area is required.', defaultTerms: commonTerms },
    ],
  },
  cleaning: {
    services: [
      { name: 'Standard cleaning', category: 'Cleaning services', kind: 'SERVICE', description: 'Routine cleaning for the agreed rooms or area.', unit: 'visit' },
      { name: 'Deep cleaning', category: 'Cleaning services', kind: 'SERVICE', description: 'Detailed cleaning for the agreed rooms or area.', unit: 'visit' },
      { name: 'Move-in or move-out cleaning', category: 'Cleaning services', kind: 'SERVICE', description: 'Turnover clean for an empty or vacated property.', unit: 'job' },
      { name: 'Window cleaning', category: 'Add-ons', kind: 'SERVICE', description: 'Clean accessible interior or exterior windows.', unit: 'window' },
      { name: 'Cleaning supplies', category: 'Materials', kind: 'PRODUCT', description: 'Consumable supplies for the service.', unit: 'visit' },
    ],
    templates: [
      { name: 'One-time clean', description: 'Set out the service, add-ons, and supplies.', workflow: 'CLEANING_VISIT', lineItems: [{ description: 'Standard cleaning', unit: 'visit' }, { description: 'Window cleaning', unit: 'window' }, { description: 'Cleaning supplies', unit: 'visit' }], defaultNotes: 'Please confirm room count, access, and requested add-ons.', defaultTerms: commonTerms },
      { name: 'Deep clean', description: 'Quote a detailed one-off cleaning visit.', workflow: 'CLEANING_VISIT', lineItems: [{ description: 'Deep cleaning', unit: 'visit' }, { description: 'Cleaning supplies', unit: 'visit' }], defaultNotes: 'The quote assumes the rooms and condition described by the customer.', defaultTerms: commonTerms },
    ],
  },
  construction: {
    services: [
      { name: 'Site visit and measurement', category: 'Planning & visits', kind: 'SERVICE', description: 'Attend site, take measurements, and discuss scope.', unit: 'visit' },
      { name: 'Skilled labour', category: 'Labour', kind: 'SERVICE', description: 'Skilled work for the agreed project scope.', unit: 'day' },
      { name: 'General labour', category: 'Labour', kind: 'SERVICE', description: 'General project labour.', unit: 'day' },
      { name: 'Building materials', category: 'Materials', kind: 'PRODUCT', description: 'Materials specified for the project.', unit: 'item' },
      { name: 'Finishing work', category: 'Finishing', kind: 'SERVICE', description: 'Finishing tasks included in the scope.', unit: 'job' },
    ],
    templates: [
      { name: 'Site assessment', description: 'Start with a visit and a scoped project estimate.', workflow: 'SITE_VISIT', lineItems: [{ description: 'Site visit and measurement', unit: 'visit' }, { description: 'Project estimate preparation', unit: 'job' }], defaultNotes: 'This assessment precedes the detailed project quotation.', defaultTerms: commonTerms },
      { name: 'Labour and materials', description: 'Separate labour, materials, and finishing.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Skilled labour', unit: 'day' }, { description: 'General labour', unit: 'day' }, { description: 'Building materials', unit: 'item' }, { description: 'Finishing work', unit: 'job' }], defaultNotes: 'Project stages and material selections are confirmed before work begins.', defaultTerms: commonTerms },
    ],
  },
  retail: {
    services: [
      { name: 'Product', category: 'Products', kind: 'PRODUCT', description: 'Add your product name, size, or model.', unit: 'item' },
      { name: 'Bulk product order', category: 'Products', kind: 'PRODUCT', description: 'Products supplied in bulk quantities.', unit: 'box' },
      { name: 'Delivery', category: 'Delivery & installation', kind: 'SERVICE', description: 'Deliver products to the customer location.', unit: 'trip' },
      { name: 'Installation', category: 'Delivery & installation', kind: 'SERVICE', description: 'Install the supplied products.', unit: 'hour' },
    ],
    templates: [
      { name: 'Product and delivery', description: 'Quote products, delivery, and installation.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Product', unit: 'item' }, { description: 'Delivery', unit: 'trip' }, { description: 'Installation', unit: 'hour' }], defaultNotes: 'Confirm product selection, quantity, and delivery address.', defaultTerms: commonTerms },
    ],
  },
  bookshop: {
    services: [
      // Textbooks - Grade 1
      { name: 'Oxford Primary Science Grade 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 1', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 1', defaultPrice: 450 },
      { name: 'KLB Primary Mathematics Grade 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 1', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 1', defaultPrice: 380 },
      { name: 'KLB Primary English Grade 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 1', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 1', defaultPrice: 350 },
      { name: 'Longhorn Kiswahili Darasa la 1', category: 'Textbooks', subcategory: 'Grade 1', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 1', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 1', defaultPrice: 320 },
      
      // Textbooks - Grade 2
      { name: 'Oxford Primary Science Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 2', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 2', defaultPrice: 450 },
      { name: 'KLB Primary Mathematics Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 2', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 2', defaultPrice: 380 },
      { name: 'KLB Primary English Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 2', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 2', defaultPrice: 350 },
      { name: 'Spotlight Social Studies Grade 2', category: 'Textbooks', subcategory: 'Grade 2', kind: 'PRODUCT', description: 'Spotlight Social Studies textbook for Grade 2', unit: 'book', publisher: 'Spotlight', gradeLevel: 'Grade 2', defaultPrice: 400 },
      
      // Textbooks - Grade 3
      { name: 'Oxford Primary Science Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 3', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 3', defaultPrice: 480 },
      { name: 'KLB Primary Mathematics Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 3', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 3', defaultPrice: 400 },
      { name: 'KLB Primary English Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 3', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 3', defaultPrice: 370 },
      { name: 'Longhorn Kiswahili Darasa la 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 3', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 3', defaultPrice: 350 },
      { name: 'KLB Primary CRE Grade 3', category: 'Textbooks', subcategory: 'Grade 3', kind: 'PRODUCT', description: 'KLB Christian Religious Education for Grade 3', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 3', defaultPrice: 320 },
      
      // Textbooks - Grade 4
      { name: 'Oxford Primary Science Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 4', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 4', defaultPrice: 500 },
      { name: 'KLB Primary Mathematics Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 4', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 4', defaultPrice: 420 },
      { name: 'KLB Primary English Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 4', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 4', defaultPrice: 390 },
      { name: 'Spotlight Social Studies Grade 4', category: 'Textbooks', subcategory: 'Grade 4', kind: 'PRODUCT', description: 'Spotlight Social Studies textbook for Grade 4', unit: 'book', publisher: 'Spotlight', gradeLevel: 'Grade 4', defaultPrice: 420 },
      
      // Textbooks - Grade 5
      { name: 'Oxford Primary Science Grade 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 5', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 5', defaultPrice: 520 },
      { name: 'KLB Primary Mathematics Grade 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 5', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 5', defaultPrice: 440 },
      { name: 'KLB Primary English Grade 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 5', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 5', defaultPrice: 410 },
      { name: 'Longhorn Kiswahili Darasa la 5', category: 'Textbooks', subcategory: 'Grade 5', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 5', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 5', defaultPrice: 380 },
      
      // Textbooks - Grade 6
      { name: 'Oxford Primary Science Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'Oxford Primary Science textbook for Grade 6', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 6', defaultPrice: 540 },
      { name: 'KLB Primary Mathematics Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'KLB Primary Mathematics textbook for Grade 6', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 6', defaultPrice: 460 },
      { name: 'KLB Primary English Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'KLB Primary English textbook for Grade 6', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 6', defaultPrice: 430 },
      { name: 'KLB Primary CRE Grade 6', category: 'Textbooks', subcategory: 'Grade 6', kind: 'PRODUCT', description: 'KLB Christian Religious Education for Grade 6', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 6', defaultPrice: 350 },
      
      // Textbooks - Grade 7
      { name: 'Oxford Science Junior Secondary Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'Oxford Science textbook for Grade 7', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 7', defaultPrice: 580 },
      { name: 'KLB Mathematics Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'KLB Mathematics textbook for Grade 7', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 7', defaultPrice: 500 },
      { name: 'KLB English Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'KLB English textbook for Grade 7', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 7', defaultPrice: 460 },
      { name: 'Spotlight Social Studies Grade 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'Spotlight Social Studies textbook for Grade 7', unit: 'book', publisher: 'Spotlight', gradeLevel: 'Grade 7', defaultPrice: 480 },
      { name: 'Longhorn Kiswahili Darasa la 7', category: 'Textbooks', subcategory: 'Grade 7', kind: 'PRODUCT', description: 'Longhorn Kiswahili textbook for Grade 7', unit: 'book', publisher: 'Longhorn', gradeLevel: 'Grade 7', defaultPrice: 420 },
      
      // Textbooks - Grade 8
      { name: 'Oxford Science Junior Secondary Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'Oxford Science textbook for Grade 8', unit: 'book', publisher: 'Oxford', gradeLevel: 'Grade 8', defaultPrice: 600 },
      { name: 'KLB Mathematics Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'KLB Mathematics textbook for Grade 8', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 8', defaultPrice: 520 },
      { name: 'KLB English Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'KLB English textbook for Grade 8', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 8', defaultPrice: 480 },
      { name: 'KLB CRE Grade 8', category: 'Textbooks', subcategory: 'Grade 8', kind: 'PRODUCT', description: 'KLB Christian Religious Education for Grade 8', unit: 'book', publisher: 'KLB', gradeLevel: 'Grade 8', defaultPrice: 370 },
      
      // Stationery
      { name: 'Mathematical set', category: 'Stationery', kind: 'PRODUCT', description: 'Complete mathematical instrument set', unit: 'set', defaultPrice: 180 },
      { name: '30cm wooden ruler', category: 'Stationery', kind: 'PRODUCT', description: '30cm wooden ruler for school use', unit: 'piece', defaultPrice: 25 },
      { name: 'HB pencils pack of 10', category: 'Stationery', kind: 'PRODUCT', description: 'Pack of 10 HB pencils', unit: 'pack', defaultPrice: 85 },
      { name: 'Blue biro pens pack of 5', category: 'Stationery', kind: 'PRODUCT', description: 'Pack of 5 blue ballpoint pens', unit: 'pack', defaultPrice: 60 },
      { name: 'A4 exercise book 100 pages', category: 'Stationery', kind: 'PRODUCT', description: 'A4 exercise book with 100 pages', unit: 'book', defaultPrice: 55 },
      { name: 'A5 exercise book 60 pages', category: 'Stationery', kind: 'PRODUCT', description: 'A5 exercise book with 60 pages', unit: 'book', defaultPrice: 35 },
      { name: 'Graph book A4', category: 'Stationery', kind: 'PRODUCT', description: 'A4 graph book for mathematics', unit: 'book', defaultPrice: 65 },
      { name: 'Drawing book A4', category: 'Stationery', kind: 'PRODUCT', description: 'A4 drawing book for art', unit: 'book', defaultPrice: 55 },
      { name: 'Crayons box of 24', category: 'Stationery', kind: 'PRODUCT', description: 'Box of 24 coloured crayons', unit: 'box', defaultPrice: 120 },
      { name: 'Colour pencils box of 12', category: 'Stationery', kind: 'PRODUCT', description: 'Box of 12 coloured pencils', unit: 'box', defaultPrice: 95 },
      { name: 'Scissors (school)', category: 'Stationery', kind: 'PRODUCT', description: 'School scissors for safe use', unit: 'piece', defaultPrice: 65 },
      { name: 'Glue stick', category: 'Stationery', kind: 'PRODUCT', description: 'Glue stick for school projects', unit: 'piece', defaultPrice: 45 },
      { name: 'Protractor', category: 'Stationery', kind: 'PRODUCT', description: 'Protractor for geometry', unit: 'piece', defaultPrice: 40 },
      { name: 'Compass set', category: 'Stationery', kind: 'PRODUCT', description: 'Compass set for geometry', unit: 'set', defaultPrice: 90 },
      { name: 'Eraser 2-pack', category: 'Stationery', kind: 'PRODUCT', description: 'Pack of 2 erasers', unit: 'pack', defaultPrice: 20 },
      { name: 'Pencil sharpener', category: 'Stationery', kind: 'PRODUCT', description: 'Pencil sharpener', unit: 'piece', defaultPrice: 20 },
      
      // School Supplies
      { name: 'School backpack', category: 'School Supplies', kind: 'PRODUCT', description: 'Durable school backpack', unit: 'piece', defaultPrice: 1200 },
      { name: 'Clear book file folder A4', category: 'School Supplies', kind: 'PRODUCT', description: 'A4 clear book file folder', unit: 'piece', defaultPrice: 95 },
      { name: 'Scientific calculator Casio FX-82ES', category: 'School Supplies', kind: 'PRODUCT', description: 'Casio FX-82ES scientific calculator', unit: 'piece', defaultPrice: 1850 },
      { name: 'Geometry set', category: 'School Supplies', kind: 'PRODUCT', description: 'Complete geometry set', unit: 'set', defaultPrice: 220 },
      { name: 'Plastic ruler set 30cm + 15cm', category: 'School Supplies', kind: 'PRODUCT', description: 'Set of plastic rulers 30cm and 15cm', unit: 'set', defaultPrice: 45 },
      
      // Reference Books
      { name: 'Oxford English Dictionary Primary', category: 'Reference Books', kind: 'PRODUCT', description: 'Oxford English Dictionary for primary schools', unit: 'book', publisher: 'Oxford', defaultPrice: 650 },
      { name: 'Kiswahili-English Dictionary', category: 'Reference Books', kind: 'PRODUCT', description: 'Kiswahili to English dictionary', unit: 'book', publisher: 'KLB', defaultPrice: 580 },
      { name: 'Kenya Primary Atlas', category: 'Reference Books', kind: 'PRODUCT', description: 'Atlas for primary schools in Kenya', unit: 'book', publisher: 'Oxford', defaultPrice: 720 },
      { name: 'Concise Thesaurus', category: 'Reference Books', kind: 'PRODUCT', description: 'Concise thesaurus for students', unit: 'book', publisher: 'Oxford', defaultPrice: 500 },
      
      // Supplementary Reading
      { name: 'Storybook collection Grade 1-3', category: 'Supplementary Reading', kind: 'PRODUCT', description: 'Collection of storybooks for Grades 1-3', unit: 'set', defaultPrice: 280 },
      { name: 'Holiday activity book', category: 'Supplementary Reading', kind: 'PRODUCT', description: 'Holiday activity book for primary students', unit: 'book', defaultPrice: 150 },
      { name: 'Reading comprehension workbook', category: 'Supplementary Reading', kind: 'PRODUCT', description: 'Reading comprehension workbook', unit: 'book', defaultPrice: 220 },
    ],
    templates: [
      { name: 'Textbook order', description: 'Quote textbooks and school supplies for a student.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Textbook', unit: 'book' }, { description: 'Exercise book', unit: 'book' }, { description: 'Stationery items', unit: 'item' }], defaultNotes: 'Confirm grade level and subject requirements.', defaultTerms: commonTerms },
      { name: 'School supplies package', description: 'Complete school supplies package for a student.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'School supplies', unit: 'item' }], defaultNotes: 'Package tailored to student grade level.', defaultTerms: commonTerms },
    ],
  },
  hardware: {
    services: [
      { name: 'Cement 50kg bag', category: 'Building Materials', kind: 'PRODUCT', description: 'Cement in 50kg bags', unit: 'bag', defaultPrice: 750 },
      { name: 'Iron sheets 3m gauge 28', category: 'Roofing Materials', kind: 'PRODUCT', description: 'Iron roofing sheets 3 metres gauge 28', unit: 'piece', defaultPrice: 850 },
      { name: 'Steel reinforcement bars 12mm', category: 'Building Materials', kind: 'PRODUCT', description: 'Steel reinforcement bars 12mm diameter', unit: 'piece', defaultPrice: 1200 },
      { name: 'PVC pipe 4-inch', category: 'Plumbing Fittings', kind: 'PRODUCT', description: 'PVC pipe 4-inch diameter', unit: 'metre', defaultPrice: 450 },
      { name: 'Electrical cable 2.5mm twin', category: 'Electrical Fittings', kind: 'PRODUCT', description: 'Twin electrical cable 2.5mm', unit: 'metre', defaultPrice: 85 },
      { name: 'Paint 20L emulsion white', category: 'Paint & Finishing', kind: 'PRODUCT', description: 'Emulsion paint 20 litre white', unit: 'bucket', defaultPrice: 2800 },
      { name: 'Door lock set', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Standard door lock set', unit: 'set', defaultPrice: 950 },
      { name: 'Hinges heavy duty pair', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Heavy duty door hinges, pair', unit: 'pair', defaultPrice: 320 },
      { name: 'Nails 4-inch box', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Box of 4-inch nails', unit: 'box', defaultPrice: 450 },
      { name: 'Timber 4x2 treated', category: 'Building Materials', kind: 'PRODUCT', description: 'Treated timber 4x2 inches', unit: 'piece', defaultPrice: 580 },
      { name: 'Screws assorted pack', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Assorted screws pack', unit: 'pack', defaultPrice: 180 },
      { name: 'Spade/jembe', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Garden spade or jembe', unit: 'piece', defaultPrice: 650 },
      { name: 'Wheelbarrow standard', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Standard wheelbarrow', unit: 'piece', defaultPrice: 4500 },
      { name: 'Padlock heavy duty', category: 'Hardware & Tools', kind: 'PRODUCT', description: 'Heavy duty padlock', unit: 'piece', defaultPrice: 420 },
    ],
    templates: [
      { name: 'Hardware supplies', description: 'Quote building materials and hardware.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Building materials', unit: 'item' }, { description: 'Hardware items', unit: 'item' }], defaultNotes: 'Confirm quantities and delivery location.', defaultTerms: commonTerms },
    ],
  },
  pharmacy: {
    services: [
      { name: 'Paracetamol 500mg tablets', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Paracetamol 500mg pain relief tablets', unit: 'pack', defaultPrice: 50 },
      { name: 'Ibuprofen 400mg tablets', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Ibuprofen 400mg anti-inflammatory tablets', unit: 'pack', defaultPrice: 80 },
      { name: 'Cough syrup 100ml', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Cough syrup 100ml bottle', unit: 'bottle', defaultPrice: 180 },
      { name: 'Antibiotic ointment', category: 'First Aid', kind: 'PRODUCT', description: 'Topical antibiotic ointment', unit: 'tube', defaultPrice: 120 },
      { name: 'Bandages assorted pack', category: 'First Aid', kind: 'PRODUCT', description: 'Assorted bandages pack', unit: 'pack', defaultPrice: 150 },
      { name: 'Digital thermometer', category: 'Health Products', kind: 'PRODUCT', description: 'Digital clinical thermometer', unit: 'piece', defaultPrice: 450 },
      { name: 'Blood pressure monitor', category: 'Health Products', kind: 'PRODUCT', description: 'Digital blood pressure monitor', unit: 'piece', defaultPrice: 2800 },
      { name: 'Multivitamins bottle', category: 'Health Products', kind: 'PRODUCT', description: 'Multivitamin supplement bottle', unit: 'bottle', defaultPrice: 650 },
      { name: 'Hand sanitizer 500ml', category: 'Personal Care', kind: 'PRODUCT', description: 'Hand sanitizer 500ml bottle', unit: 'bottle', defaultPrice: 280 },
      { name: 'Face masks box of 50', category: 'Personal Care', kind: 'PRODUCT', description: 'Disposable face masks box of 50', unit: 'box', defaultPrice: 450 },
      { name: 'Antiseptic liquid 500ml', category: 'First Aid', kind: 'PRODUCT', description: 'Antiseptic liquid 500ml', unit: 'bottle', defaultPrice: 320 },
      { name: 'Pain relief gel', category: 'OTC Medicines', kind: 'PRODUCT', description: 'Topical pain relief gel', unit: 'tube', defaultPrice: 380 },
    ],
    templates: [
      { name: 'Health supplies order', description: 'Quote medicines and health products.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Medicine', unit: 'item' }, { description: 'Health product', unit: 'item' }], defaultNotes: 'Confirm product availability and prescription requirements.', defaultTerms: commonTerms },
    ],
  },
  restaurant: {
    services: [
      { name: 'Breakfast special', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Full breakfast meal', unit: 'plate', defaultPrice: 350 },
      { name: 'Lunch meal', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Standard lunch meal', unit: 'plate', defaultPrice: 450 },
      { name: 'Dinner meal', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Dinner meal', unit: 'plate', defaultPrice: 550 },
      { name: 'Soft drinks', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Assorted soft drinks', unit: 'bottle', defaultPrice: 100 },
      { name: 'Fresh juice', category: 'Food & Beverages', kind: 'PRODUCT', description: 'Fresh fruit juice', unit: 'glass', defaultPrice: 150 },
      { name: 'Catering buffet per person', category: 'Catering Packages', kind: 'SERVICE', description: 'Buffet catering per person', unit: 'person', defaultPrice: 850 },
      { name: 'Event catering setup', category: 'Catering Packages', kind: 'SERVICE', description: 'Event catering setup and service', unit: 'event', defaultPrice: 5000 },
      { name: 'Packed lunch box', category: 'Catering Packages', kind: 'PRODUCT', description: 'Individual packed lunch box', unit: 'box', defaultPrice: 380 },
      { name: 'Birthday cake', category: 'Bakery', kind: 'PRODUCT', description: 'Custom birthday cake', unit: 'cake', defaultPrice: 2500 },
      { name: 'Pastries assorted', category: 'Bakery', kind: 'PRODUCT', description: 'Assorted pastries', unit: 'piece', defaultPrice: 120 },
      { name: 'Coffee/tea service', category: 'Food & Beverages', kind: 'SERVICE', description: 'Coffee or tea service per person', unit: 'person', defaultPrice: 80 },
    ],
    templates: [
      { name: 'Event catering', description: 'Quote catering services for an event.', workflow: 'CATERING_EVENT', lineItems: [{ description: 'Catering buffet per person', unit: 'person' }, { description: 'Event catering setup', unit: 'event' }], defaultNotes: 'Confirm guest count and menu preferences.', defaultTerms: commonTerms },
      { name: 'Daily meal order', description: 'Quote regular meal orders.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Meal', unit: 'plate' }, { description: 'Beverages', unit: 'bottle' }], defaultNotes: 'Confirm delivery time and location.', defaultTerms: commonTerms },
    ],
  },
  auto_repair: {
    services: [
      { name: 'Vehicle inspection', category: 'Diagnostics', kind: 'SERVICE', description: 'Comprehensive vehicle inspection', unit: 'job', defaultPrice: 1500 },
      { name: 'Engine diagnostics', category: 'Diagnostics', kind: 'SERVICE', description: 'Engine diagnostic scan and report', unit: 'job', defaultPrice: 2000 },
      { name: 'Oil change', category: 'Labour', kind: 'SERVICE', description: 'Engine oil and filter change', unit: 'job', defaultPrice: 1200 },
      { name: 'Brake service', category: 'Labour', kind: 'SERVICE', description: 'Brake system service and inspection', unit: 'job', defaultPrice: 2500 },
      { name: 'Tyre replacement', category: 'Labour', kind: 'SERVICE', description: 'Tyre removal and replacement', unit: 'tyre', defaultPrice: 500 },
      { name: 'Battery replacement', category: 'Labour', kind: 'SERVICE', description: 'Car battery replacement', unit: 'job', defaultPrice: 800 },
      { name: 'Mechanic labour hourly', category: 'Labour', kind: 'SERVICE', description: 'Mechanic labour per hour', unit: 'hour', defaultPrice: 1500 },
      { name: 'Engine oil 5L', category: 'Spare Parts', kind: 'PRODUCT', description: 'Engine oil 5 litre container', unit: 'bottle', defaultPrice: 2800 },
      { name: 'Oil filter', category: 'Spare Parts', kind: 'PRODUCT', description: 'Engine oil filter', unit: 'piece', defaultPrice: 650 },
      { name: 'Brake pads set', category: 'Spare Parts', kind: 'PRODUCT', description: 'Brake pads set', unit: 'set', defaultPrice: 3500 },
      { name: 'Car battery', category: 'Spare Parts', kind: 'PRODUCT', description: 'Car battery', unit: 'piece', defaultPrice: 8500 },
      { name: 'Coolant 1L', category: 'Consumables', kind: 'PRODUCT', description: 'Engine coolant 1 litre', unit: 'bottle', defaultPrice: 450 },
    ],
    templates: [
      { name: 'Vehicle service', description: 'Quote vehicle service with parts and labour.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Inspection', unit: 'job' }, { description: 'Labour', unit: 'hour' }, { description: 'Parts', unit: 'item' }], defaultNotes: 'Parts availability confirmed after inspection.', defaultTerms: commonTerms },
    ],
  },
  salon: {
    services: [
      { name: 'Haircut - mens', category: 'Hair Services', kind: 'SERVICE', description: 'Mens haircut and styling', unit: 'job', defaultPrice: 300 },
      { name: 'Haircut - ladies', category: 'Hair Services', kind: 'SERVICE', description: 'Ladies haircut and styling', unit: 'job', defaultPrice: 500 },
      { name: 'Hair braiding', category: 'Hair Services', kind: 'SERVICE', description: 'Hair braiding service', unit: 'job', defaultPrice: 1200 },
      { name: 'Hair weaving', category: 'Hair Services', kind: 'SERVICE', description: 'Hair weaving service', unit: 'job', defaultPrice: 2500 },
      { name: 'Hair colouring', category: 'Hair Services', kind: 'SERVICE', description: 'Hair colouring service', unit: 'job', defaultPrice: 2000 },
      { name: 'Manicure', category: 'Beauty Services', kind: 'SERVICE', description: 'Manicure service', unit: 'job', defaultPrice: 500 },
      { name: 'Pedicure', category: 'Beauty Services', kind: 'SERVICE', description: 'Pedicure service', unit: 'job', defaultPrice: 650 },
      { name: 'Facial treatment', category: 'Beauty Services', kind: 'SERVICE', description: 'Facial treatment', unit: 'job', defaultPrice: 1500 },
      { name: 'Makeup service', category: 'Beauty Services', kind: 'SERVICE', description: 'Professional makeup service', unit: 'job', defaultPrice: 2500 },
      { name: 'Hair relaxer', category: 'Products', kind: 'PRODUCT', description: 'Hair relaxer product', unit: 'bottle', defaultPrice: 850 },
      { name: 'Shampoo', category: 'Products', kind: 'PRODUCT', description: 'Professional shampoo', unit: 'bottle', defaultPrice: 650 },
    ],
    templates: [
      { name: 'Salon service', description: 'Quote salon services and products.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Service', unit: 'job' }, { description: 'Products', unit: 'item' }], defaultNotes: 'Confirm service requirements and timing.', defaultTerms: commonTerms },
    ],
  },
  tailoring: {
    services: [
      { name: 'Suit tailoring', category: 'Sewing Services', kind: 'SERVICE', description: 'Custom suit tailoring', unit: 'suit', defaultPrice: 5500 },
      { name: 'Dress making', category: 'Sewing Services', kind: 'SERVICE', description: 'Custom dress making', unit: 'dress', defaultPrice: 3500 },
      { name: 'Shirt tailoring', category: 'Sewing Services', kind: 'SERVICE', description: 'Custom shirt tailoring', unit: 'shirt', defaultPrice: 1800 },
      { name: 'Trouser hemming', category: 'Alterations', kind: 'SERVICE', description: 'Trouser hemming service', unit: 'piece', defaultPrice: 250 },
      { name: 'Garment repair', category: 'Alterations', kind: 'SERVICE', description: 'General garment repair', unit: 'job', defaultPrice: 400 },
      { name: 'Zipper replacement', category: 'Alterations', kind: 'SERVICE', description: 'Zipper replacement service', unit: 'job', defaultPrice: 300 },
      { name: 'Cotton fabric per metre', category: 'Fabrics', kind: 'PRODUCT', description: 'Cotton fabric', unit: 'metre', defaultPrice: 450 },
      { name: 'Suiting fabric per metre', category: 'Fabrics', kind: 'PRODUCT', description: 'Suiting fabric', unit: 'metre', defaultPrice: 1200 },
      { name: 'Lining fabric per metre', category: 'Fabrics', kind: 'PRODUCT', description: 'Lining fabric', unit: 'metre', defaultPrice: 280 },
      { name: 'Buttons set', category: 'Accessories', kind: 'PRODUCT', description: 'Buttons set for garment', unit: 'set', defaultPrice: 120 },
    ],
    templates: [
      { name: 'Custom tailoring', description: 'Quote custom tailoring with fabric.', workflow: 'LABOUR_AND_MATERIALS', lineItems: [{ description: 'Tailoring service', unit: 'piece' }, { description: 'Fabric', unit: 'metre' }, { description: 'Accessories', unit: 'item' }], defaultNotes: 'Measurements and fabric selection confirmed before work begins.', defaultTerms: commonTerms },
    ],
  },
  printing: {
    services: [
      { name: 'Business cards 100 copies', category: 'Print Jobs', kind: 'PRODUCT', description: 'Business cards 100 copies', unit: 'set', defaultPrice: 850 },
      { name: 'Flyers A5 500 copies', category: 'Print Jobs', kind: 'PRODUCT', description: 'A5 flyers 500 copies', unit: 'set', defaultPrice: 2500 },
      { name: 'Posters A3 colour', category: 'Print Jobs', kind: 'PRODUCT', description: 'A3 colour posters', unit: 'piece', defaultPrice: 180 },
      { name: 'Brochures A4 tri-fold', category: 'Print Jobs', kind: 'PRODUCT', description: 'A4 tri-fold brochures', unit: 'piece', defaultPrice: 85 },
      { name: 'Banner printing per sqm', category: 'Print Jobs', kind: 'PRODUCT', description: 'Banner printing per square metre', unit: 'sqm', defaultPrice: 650 },
      { name: 'Logo design', category: 'Design Services', kind: 'SERVICE', description: 'Professional logo design', unit: 'job', defaultPrice: 5000 },
      { name: 'Brochure design', category: 'Design Services', kind: 'SERVICE', description: 'Brochure design service', unit: 'job', defaultPrice: 3500 },
      { name: 'Lamination A4', category: 'Finishing', kind: 'SERVICE', description: 'A4 lamination', unit: 'page', defaultPrice: 50 },
      { name: 'Binding spiral', category: 'Finishing', kind: 'SERVICE', description: 'Spiral binding service', unit: 'book', defaultPrice: 150 },
      { name: 'Photocopying black & white', category: 'Print Jobs', kind: 'SERVICE', description: 'Black and white photocopying', unit: 'page', defaultPrice: 5 },
    ],
    templates: [
      { name: 'Print order', description: 'Quote printing and finishing services.', workflow: 'PRODUCT_DELIVERY', lineItems: [{ description: 'Print job', unit: 'set' }, { description: 'Finishing', unit: 'job' }], defaultNotes: 'Confirm artwork files and quantities.', defaultTerms: commonTerms },
    ],
  },
  events: {
    services: [
      { name: 'Venue rental', category: 'Venue', kind: 'SERVICE', description: 'Event venue rental', unit: 'day', defaultPrice: 25000 },
      { name: 'Catering per person', category: 'Catering', kind: 'SERVICE', description: 'Event catering per person', unit: 'person', defaultPrice: 1200 },
      { name: 'Event decor', category: 'Decor', kind: 'SERVICE', description: 'Event decoration service', unit: 'event', defaultPrice: 15000 },
      { name: 'Photography service', category: 'Entertainment', kind: 'SERVICE', description: 'Event photography service', unit: 'event', defaultPrice: 12000 },
      { name: 'DJ service', category: 'Entertainment', kind: 'SERVICE', description: 'DJ and sound system', unit: 'event', defaultPrice: 10000 },
      { name: 'Master of ceremony', category: 'Entertainment', kind: 'SERVICE', description: 'MC service', unit: 'event', defaultPrice: 8000 },
      { name: 'Event coordination', category: 'Coordination', kind: 'SERVICE', description: 'Full event coordination service', unit: 'event', defaultPrice: 20000 },
      { name: 'Tent rental large', category: 'Equipment', kind: 'SERVICE', description: 'Large tent rental', unit: 'piece', defaultPrice: 8000 },
      { name: 'Chairs rental per 100', category: 'Equipment', kind: 'SERVICE', description: 'Chair rental per 100 pieces', unit: 'set', defaultPrice: 3500 },
      { name: 'Tables rental per 10', category: 'Equipment', kind: 'SERVICE', description: 'Table rental per 10 pieces', unit: 'set', defaultPrice: 2500 },
    ],
    templates: [
      { name: 'Event package', description: 'Quote comprehensive event services.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Venue rental', unit: 'day' }, { description: 'Catering per person', unit: 'person' }, { description: 'Decor', unit: 'event' }, { description: 'Entertainment', unit: 'event' }], defaultNotes: 'Confirm guest count, date, and service requirements.', defaultTerms: commonTerms },
    ],
  },
  photography: {
    services: [
      { name: 'Portrait session', category: 'Sessions', kind: 'SERVICE', description: 'Studio portrait session', unit: 'session', defaultPrice: 5000 },
      { name: 'Wedding photography', category: 'Packages', kind: 'SERVICE', description: 'Full day wedding photography', unit: 'event', defaultPrice: 35000 },
      { name: 'Event photography', category: 'Packages', kind: 'SERVICE', description: 'Event photography service', unit: 'event', defaultPrice: 15000 },
      { name: 'Product photography', category: 'Sessions', kind: 'SERVICE', description: 'Product photography per item', unit: 'item', defaultPrice: 800 },
      { name: 'Photo editing per image', category: 'Services', kind: 'SERVICE', description: 'Professional photo editing', unit: 'image', defaultPrice: 300 },
      { name: 'Printed photo 8x10', category: 'Products', kind: 'PRODUCT', description: 'Printed photo 8x10 inches', unit: 'piece', defaultPrice: 450 },
      { name: 'Photo album 20 pages', category: 'Products', kind: 'PRODUCT', description: 'Professional photo album 20 pages', unit: 'album', defaultPrice: 4500 },
      { name: 'Digital photos USB', category: 'Products', kind: 'PRODUCT', description: 'Digital photos on USB drive', unit: 'set', defaultPrice: 1500 },
      { name: 'Canvas print large', category: 'Products', kind: 'PRODUCT', description: 'Large canvas print', unit: 'piece', defaultPrice: 3500 },
      { name: 'Passport photos 4 copies', category: 'Services', kind: 'SERVICE', description: 'Passport photos 4 copies', unit: 'set', defaultPrice: 250 },
    ],
    templates: [
      { name: 'Photography package', description: 'Quote photography session and products.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Photography session', unit: 'session' }, { description: 'Photo editing', unit: 'image' }, { description: 'Products', unit: 'item' }], defaultNotes: 'Confirm session date, location, and deliverables.', defaultTerms: commonTerms },
    ],
  },
  // ---- Buyer-side institutions ----
  // These organisations buy through requisitions and budgets rather than selling
  // services, so the starter items describe common procurement categories instead
  // of priced deliverables. Prices start at zero until the institution sets them.
  government: {
    services: [
      { name: 'Stationery and office consumables', category: 'Office supplies', kind: 'PRODUCT', description: 'Paper, toner, pens and similar consumables.', unit: 'lot' },
      { name: 'ICT equipment', category: 'ICT & equipment', kind: 'PRODUCT', description: 'Computers, networking and peripherals.', unit: 'unit' },
      { name: 'Furniture and fittings', category: 'Furniture', kind: 'PRODUCT', description: 'Desks, chairs and office furniture.', unit: 'unit' },
      { name: 'Cleaning and sanitation services', category: 'Facilities', kind: 'SERVICE', description: 'Routine cleaning and sanitation.', unit: 'month' },
      { name: 'Vehicle maintenance and fuel', category: 'Transport', kind: 'SERVICE', description: 'Fleet servicing, repairs and fuel.', unit: 'month' },
      { name: 'Professional consultancy', category: 'Professional services', kind: 'SERVICE', description: 'Technical or advisory consultancy.', unit: 'day' },
    ],
    templates: [
      { name: 'Procurement requisition', description: 'Capture a requirement for internal approval before sourcing.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Stationery and office consumables', unit: 'lot' }, { description: 'ICT equipment', unit: 'unit' }], defaultNotes: 'All items require approval before an RFQ is issued to suppliers.', defaultTerms: commonTerms },
      { name: 'Tender response evaluation', description: 'Compare supplier responses against a published requirement.', workflow: 'TENDER_EVALUATION', lineItems: [{ description: 'Professional consultancy', unit: 'day' }, { description: 'ICT equipment', unit: 'unit' }], defaultNotes: 'Award is subject to budget availability and approval sign-off.', defaultTerms: commonTerms },
    ],
  },
  ngo: {
    services: [
      { name: 'Programme supplies', category: 'Programme delivery', kind: 'PRODUCT', description: 'Consumables and materials for programme delivery.', unit: 'lot' },
      { name: 'Field transport and logistics', category: 'Logistics', kind: 'SERVICE', description: 'Vehicle hire, fuel and field logistics.', unit: 'month' },
      { name: 'Training and workshops', category: 'Capacity building', kind: 'SERVICE', description: 'Facilitated training sessions and venues.', unit: 'session' },
      { name: 'Monitoring and evaluation', category: 'Professional services', kind: 'SERVICE', description: 'Independent M&E support.', unit: 'assignment' },
      { name: 'Visibility and communications', category: 'Communications', kind: 'SERVICE', description: 'Printing, branding and outreach materials.', unit: 'campaign' },
    ],
    templates: [
      { name: 'Programme procurement requisition', description: 'Requisition donor-funded programme purchases.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Programme supplies', unit: 'lot' }, { description: 'Field transport and logistics', unit: 'month' }], defaultNotes: 'Purchases must be charged to an approved budget line.', defaultTerms: commonTerms },
      { name: 'Service engagement', description: 'Engage a consultant or service provider.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Monitoring and evaluation', unit: 'assignment' }, { description: 'Training and workshops', unit: 'session' }], defaultNotes: 'Deliverables follow the terms of reference attached to this request.', defaultTerms: commonTerms },
    ],
  },
  university: {
    services: [
      { name: 'Laboratory consumables', category: 'Laboratory', kind: 'PRODUCT', description: 'Reagents, glassware and lab consumables.', unit: 'lot' },
      { name: 'Library books and journals', category: 'Library', kind: 'PRODUCT', description: 'Textbooks, journals and e-resources.', unit: 'item' },
      { name: 'IT and teaching equipment', category: 'ICT & equipment', kind: 'PRODUCT', description: 'Computers, projectors and lab equipment.', unit: 'unit' },
      { name: 'Research services', category: 'Research', kind: 'SERVICE', description: 'Fieldwork, analysis and research support.', unit: 'project' },
      { name: 'Campus maintenance', category: 'Facilities', kind: 'SERVICE', description: 'Repairs and grounds maintenance.', unit: 'month' },
    ],
    templates: [
      { name: 'Departmental requisition', description: 'Request supplies for a department or faculty.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Laboratory consumables', unit: 'lot' }, { description: 'Library books and journals', unit: 'item' }], defaultNotes: 'Requisitions are charged to the department budget line.', defaultTerms: commonTerms },
      { name: 'Research procurement', description: 'Procure equipment and services for a research project.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'IT and teaching equipment', unit: 'unit' }, { description: 'Research services', unit: 'project' }], defaultNotes: 'Spending must be within the approved grant allocation.', defaultTerms: commonTerms },
    ],
  },
  school: {
    services: [
      { name: 'Books and learning materials', category: 'Learning materials', kind: 'PRODUCT', description: 'Textbooks, exercise books and teaching aids.', unit: 'item' },
      { name: 'Stationery and exam supplies', category: 'Stationery', kind: 'PRODUCT', description: 'Paper, printing and examination consumables.', unit: 'lot' },
      { name: 'Furniture and fittings', category: 'Furniture', kind: 'PRODUCT', description: 'Desks, chairs and classroom furniture.', unit: 'unit' },
      { name: 'Catering and food supplies', category: 'Catering', kind: 'PRODUCT', description: 'Food and catering supplies.', unit: 'term' },
      { name: 'Grounds and maintenance', category: 'Facilities', kind: 'SERVICE', description: 'Repairs, cleaning and grounds work.', unit: 'month' },
    ],
    templates: [
      { name: 'School requisition', description: 'Request term supplies for a school.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Books and learning materials', unit: 'item' }, { description: 'Stationery and exam supplies', unit: 'lot' }], defaultNotes: 'Requests are consolidated per term before sourcing.', defaultTerms: commonTerms },
      { name: 'Facilities request', description: 'Request repairs or maintenance work.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Grounds and maintenance', unit: 'month' }, { description: 'Furniture and fittings', unit: 'unit' }], defaultNotes: 'Work is scheduled subject to budget availability.', defaultTerms: commonTerms },
    ],
  },
  hospital: {
    services: [
      { name: 'Pharmaceuticals and drugs', category: 'Pharmacy', kind: 'PRODUCT', description: 'Licensed medicines and pharmaceutical stock.', unit: 'lot' },
      { name: 'Medical consumables', category: 'Medical supplies', kind: 'PRODUCT', description: 'Gloves, syringes, dressings and disposables.', unit: 'lot' },
      { name: 'Laboratory reagents', category: 'Laboratory', kind: 'PRODUCT', description: 'Diagnostic reagents and lab consumables.', unit: 'lot' },
      { name: 'Medical equipment maintenance', category: 'Biomedical', kind: 'SERVICE', description: 'Servicing and repair of medical devices.', unit: 'visit' },
      { name: 'Waste management', category: 'Facilities', kind: 'SERVICE', description: 'Clinical waste collection and disposal.', unit: 'month' },
    ],
    templates: [
      { name: 'Clinical requisition', description: 'Request medicines and consumables for a department.', workflow: 'PROCUREMENT_REQUISITION', lineItems: [{ description: 'Pharmaceuticals and drugs', unit: 'lot' }, { description: 'Medical consumables', unit: 'lot' }], defaultNotes: 'Requests require clinical and budget approval before sourcing.', defaultTerms: commonTerms },
      { name: 'Equipment service request', description: 'Request servicing or repair of medical equipment.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Medical equipment maintenance', unit: 'visit' }, { description: 'Laboratory reagents', unit: 'lot' }], defaultNotes: 'Service is scheduled with the approved biomedical vendor.', defaultTerms: commonTerms },
    ],
  },
}

const generalPack: IndustryPack = {
  services: [
    { name: 'Discovery or assessment', category: 'Planning', kind: 'SERVICE', description: 'Initial meeting or assessment.', unit: 'session' },
    { name: 'Professional service', category: 'Services', kind: 'SERVICE', description: 'Describe the service and deliverable.', unit: 'hour' },
    { name: 'Project deliverable', category: 'Deliverables', kind: 'SERVICE', description: 'A defined project output.', unit: 'item' },
    { name: 'Materials or expenses', category: 'Materials & expenses', kind: 'PRODUCT', description: 'Materials or agreed project expenses.', unit: 'item' },
  ],
  templates: [
    { name: 'Service engagement', description: 'Quote a professional service with clear deliverables.', workflow: 'SERVICE_ENGAGEMENT', lineItems: [{ description: 'Discovery or assessment', unit: 'session' }, { description: 'Professional service', unit: 'hour' }, { description: 'Project deliverable', unit: 'item' }], defaultNotes: 'Deliverables and timing follow the scope listed in this quote.', defaultTerms: commonTerms },
    { name: 'Fixed-scope project', description: 'Break a project into scoped deliverables.', workflow: 'PROJECT_SCOPE', lineItems: [{ description: 'Project deliverable', unit: 'item' }, { description: 'Professional service', unit: 'hour' }, { description: 'Materials or expenses', unit: 'item' }], defaultNotes: 'Work outside this scope will be quoted separately for approval.', defaultTerms: commonTerms },
  ],
}

export function getLegacyIndustryPackDefinitions(): IndustryPackDefinition[] {
  return packMetadata.map((metadata) => ({ ...metadata, ...packs[metadata.slug] }))
}

function getFallbackIndustryPack(businessType: string | null | undefined): IndustryPack {
  const value = (businessType ?? '').toLowerCase()
  if (value.includes('handyman') || value.includes('home repair')) return packs.handyman
  if (value.includes('plumb')) return packs.plumbing
  if (value.includes('electric')) return packs.electrical
  if (value.includes('clean')) return packs.cleaning
  if (value.includes('construction') || value.includes('contract')) return packs.construction
  if (value.includes('retail') || value.includes('product')) return packs.retail
  if (value.includes('book') || value.includes('stationery') || value.includes('bookshop')) return packs.bookshop
  if (value.includes('hardware') || value.includes('ironmonger')) return packs.hardware
  if (value.includes('pharm') || value.includes('chemist') || value.includes('drug')) return packs.pharmacy
  if (value.includes('restaurant') || value.includes('cater') || value.includes('food') || value.includes('cafe')) return packs.restaurant
  if (value.includes('auto') || value.includes('garage') || value.includes('mechanic') || value.includes('car repair')) return packs.auto_repair
  if (value.includes('salon') || value.includes('barber') || value.includes('beauty')) return packs.salon
  if (value.includes('tailor') || value.includes('fashion') || value.includes('sew')) return packs.tailoring
  if (value.includes('print')) return packs.printing
  if (value.includes('event') || value.includes('wedding')) return packs.events
  if (value.includes('photo')) return packs.photography
  return generalPack
}

type IndustryPackResolver = (businessType: string | null | undefined) => Promise<IndustryPack | null | undefined>
let industryPackResolver: IndustryPackResolver | null = null

export function setIndustryPackResolver(resolver: IndustryPackResolver) {
  industryPackResolver = resolver
}

export async function getIndustryPack(businessType: string | null | undefined): Promise<IndustryPack> {
  if (industryPackResolver) {
    try {
      const pack = await industryPackResolver(businessType)
      if (pack) return pack
      if (pack === null) return generalPack
    } catch (error) {
      console.error('[industry-packs] Database lookup failed; using the built-in fallback.', error instanceof Error ? error.message : 'Unknown error')
    }
  }
  return getFallbackIndustryPack(businessType)
}

import { extractLineItemsDeterministically } from '../dist/sourcing-extract.js'

const dropped = [
  'hi', 'hello', 'hey', 'heya', 'hiya', 'howdy', 'yo', 'sup', 'greetings',
  'good morning', 'good afternoon', 'good evening', 'Good Morning!',
  'morning', 'afternoon', 'evening', 'hallo', 'jambo', 'habari', 'sasa', 'mambo',
  'bonjour', 'salamu', 'hi there', 'hello there', 'hey all', 'hi everyone',
  'hello team', 'hi sir', 'hey guys', 'hi there again', 'hello once more',
  'thanks', 'thank you', 'thank you very much', 'many thanks', 'cheers',
  'ok', 'okay', 'k', 'yes', 'no', 'yep', 'nope', 'sure', 'great', 'nice',
  'cool', 'perfect', 'alright', 'fine', 'noted', 'got it',
  'test', 'testing', 'test test', 'hello world', 'help', 'start', 'begin',
  'i need', 'we need', 'i need some', 'we would like', 'please quote',
  'some', 'things', 'items', 'stuff', 'something', 'anything', 'more',
  'who are you', 'what can you do', 'how does this work', 'what is this',
  'anyone there', 'are you there', 'can you help', 'can you help me', 'help me',
  'Hi!', 'Hello.', 'hey?', 'hi!!!',
]

// [input, expected "description|quantity|unit" triples]
const kept = [
  ['hi, I need some chairs', ['chairs||unit']],
  ['hey can you quote 50 chairs', ['chairs|50|unit']],
  ['Hello, 20 desks please', ['desks|20|unit']],
  ['good morning, we need 200 bags cement', ['bags cement|200|bags']],
  ['Good morning! We need 200 bags of cement', ['bags of cement|200|bags']],
  ['Good Morning! We need 200 bags of cement', ['bags of cement|200|bags']],
  ['Jambo, 5 reams of paper', ['reams of paper|5|reams']],
  ['hi, 50 chairs', ['chairs|50|unit']],
  ['I need 50 office chairs', ['office chairs|50|unit']],
  ['200 bags cement 50kg', ['bags cement 50kg|200|bags']],
  ['PVC pipes 1/2 inch x 200', ['PVC pipes 1/2 inch|200|unit']],
  ['40 exercise books', ['exercise books|40|unit']],
  ['we would like to order 12 laptops', ['laptops|12|unit']],
  ['please quote for 20 desks', ['desks|20|unit']],
  ['could you send me 20 desks', ['desks|20|unit']],
  ['Can you supply 20 desks', ['desks|20|unit']],
  ['Can opener, 20 pcs', ['Can opener|20|unit']],
  ['hi, I need 50 office chairs and 20 desktop computers', ['office chairs|50|unit', 'desktop computers|20|unit']],
  ['Hello, we need the following for our school:', []],
  ['Hey there, please send 15 reams of paper', ['reams of paper|15|reams']],
  ['Habari, naomba 10 chairs', ['naomba 10 chairs||unit']],
  ['Good morning, can you quote 30 reams of paper please', ['reams of paper|30|reams']],
  ['Please supply 10 desks', ['desks|10|unit']],
  ['thanks, 20 chairs', ['chairs|20|unit']],
  ['30 reams of paper', ['reams of paper|30|reams']],
  ['3 units of pens', ['pens|3|unit']],
]

let fails = 0
let droppedOk = 0
for (const input of dropped) {
  const items = extractLineItemsDeterministically(input)
  if (items.length === 0) droppedOk++
  else {
    fails++
    console.log(`  FAIL dropped "${input}" -> ${JSON.stringify(items.map((i) => `${i.description} x${i.quantity}`))}`)
  }
}

let keptOk = 0
for (const [input, expected] of kept) {
  const items = extractLineItemsDeterministically(input)
  const got = items.map((i) => `${i.description}|${i.quantity}|${i.unit}`)
  if (JSON.stringify(got) === JSON.stringify(expected)) keptOk++
  else {
    fails++
    console.log(`  FAIL kept "${input}"\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(expected)}`)
  }
}

console.log(`\ndropped ok: ${droppedOk} / ${dropped.length}`)
console.log(`kept ok:    ${keptOk} / ${kept.length}`)
console.log(`failures:   ${fails}`)
process.exit(fails ? 1 : 0)

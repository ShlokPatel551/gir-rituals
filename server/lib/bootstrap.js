import bcrypt from 'bcryptjs';
import db from '../db.js';

const STARTER_PRODUCTS = [
  ['milk',   'Pure Gir Cow Milk',    70,   'litre', '🥛', 'Fresh A2 Gir cow milk delivered daily from our farm in Gir.', ['A2 protein', 'Farm fresh daily', 'No preservatives']],
  ['ghee',   'Traditional Gir Ghee', 1200, 'kg',    '🫙', 'Hand-churned bilona ghee from pure Gir cow milk.',            ['Bilona method', 'Rich aroma', 'Ayurvedic quality']],
  ['paneer', 'Fresh Gir Paneer',     280,  '250g',  '🧀', 'Soft, crumbly paneer from pure Gir cow milk.',                ['High protein', 'No preservatives', 'Made fresh daily']],
  ['curd',   'Gir Cow Curd',         60,   '500g',  '🥣', 'Thick, probiotic-rich curd set from Gir cow milk.',           ['Probiotic-rich', 'Digestive aid', 'Pure A2 milk']],
];

/** On an empty database, add the starter catalogue and the first owner account. */
export function bootstrap(log = console) {
  if (!db.prepare('SELECT 1 AS x FROM products LIMIT 1').get()) {
    const ins = db.prepare('INSERT INTO products (id,name,price,unit,image,description,benefits) VALUES (?,?,?,?,?,?,?)');
    for (const [id, name, price, unit, image, description, benefits] of STARTER_PRODUCTS)
      ins.run(id, name, price, unit, image, description, JSON.stringify(benefits));
    log.info('Added starter products');
  }

  if (!db.prepare('SELECT 1 AS x FROM users WHERE is_admin=1 LIMIT 1').get()) {
    const password = process.env.ADMIN_INITIAL_PASSWORD;
    if (!password || password.length < 8) {
      log.warn('No admin account exists. Set ADMIN_INITIAL_PASSWORD (8+ characters) and restart to create one.');
      return;
    }
    const email = (process.env.ADMIN_EMAIL || 'owner@girrituals.com').toLowerCase().trim();
    db.prepare(
      "INSERT INTO users (client_id,first_name,last_name,email,phone,password_hash,is_admin,role,admin_role) VALUES (?,?,?,?,?,?,1,'admin','owner')"
    ).run('GRADMIN01', 'Admin', 'Owner', email, '', bcrypt.hashSync(password, 10));
    log.info(`Created owner account ${email}`);
  }
}

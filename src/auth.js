const jwt = require('jsonwebtoken');

function buatToken(user) {
  return jwt.sign(
    { idUser: user.id_user, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES || '7d' }
  );
}

// Middleware: wajib membawa header  Authorization: Bearer <token>
function wajibLogin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Silakan masuk terlebih dahulu.' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ message: 'Sesi berakhir. Silakan masuk lagi.' });
  }
}

function wajibAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ message: 'Khusus admin.' });
  next();
}

module.exports = { buatToken, wajibLogin, wajibAdmin };

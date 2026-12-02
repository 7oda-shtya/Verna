import jwt from 'jsonwebtoken';

export function generateToken(user, expiresIn = '30d') {
  return jwt.sign(
    { userId: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn }
  );
}


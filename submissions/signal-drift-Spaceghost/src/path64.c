static double draw53(uint32_t lo, uint32_t hi) {
  return (hi * 2097152.0 + (lo >> 11)) * 0x1p-53;
}

static double fold_edge(double v) {
  if (v < 500.0) return 1000.0 - v;
  if (v > 9500.0) return 19000.0 - v;
  return v;
}

static Term path64_run(Env e, Term *f, IoWork *w) {
  static double x, y;
  double u = draw53(f[1], f[2]);
  if (f[0]) {
    x = 500.0 + 9000.0 * u;
    y = 500.0 + 9000.0 * draw53(f[3], f[4]);
  } else {
    double angle = 6.2831853071795864769 * u;
    x = fold_edge(x + 3000.0 * cos(angle));
    y = fold_edge(y + 3000.0 * sin(angle));
  }
  return io_tup(e, f32_rewrap((float)x), f32_rewrap((float)y));
}

static void __attribute__((constructor)) path64_register(void) {
  io_eff(CID(path64), path64_run);
}


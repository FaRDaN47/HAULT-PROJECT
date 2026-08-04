import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuthStore } from '../store/auth.store';
import { Button, Input, Select, Card } from '../components/ui/primitives';

const VEHICLE_TYPES = ['motorbike', 'van', 'pickup', 'box_truck', 'flatbed'];

export default function Auth({ mode }) {
  const isRegister = mode === 'register';
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);

  const [role, setRole] = useState(searchParams.get('role') === 'mover' ? 'mover' : 'customer');
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    password: '',
    identifier: '',
    vehicleType: 'van',
    vehiclePlate: '',
    nationalIdNumber: '',
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const homeFor = (user) => (user.role === 'mover' ? '/app/mover' : '/app/dashboard');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const user = isRegister
        ? await register({
            fullName: form.fullName,
            phone: form.phone,
            password: form.password,
            role,
            ...(role === 'mover'
              ? { vehicleType: form.vehicleType, vehiclePlate: form.vehiclePlate, nationalIdNumber: form.nationalIdNumber }
              : {}),
          })
        : await login(form.identifier, form.password);
      navigate(homeFor(user), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-6 block text-center font-display text-2xl font-bold text-navy">
          HaulIt
        </Link>
        <Card className="p-6">
          <h1 className="font-display text-xl font-semibold text-ink">{isRegister ? 'Create your account' : 'Welcome back'}</h1>

          {isRegister && (
            <div className="mt-4 grid grid-cols-2 gap-2">
              {['customer', 'mover'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`min-h-11 rounded-lg border text-sm font-semibold capitalize ${
                    role === r ? 'border-navy bg-navy text-white' : 'border-line text-ink'
                  }`}
                >
                  {r === 'customer' ? 'I need a mover' : 'I am a mover'}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {isRegister ? (
              <>
                <Input label="Full name" value={form.fullName} onChange={update('fullName')} required />
                <Input label="Phone number" placeholder="0712 345 678" value={form.phone} onChange={update('phone')} required />
                {role === 'mover' && (
                  <>
                    <Select label="Vehicle type" value={form.vehicleType} onChange={update('vehicleType')}>
                      {VEHICLE_TYPES.map((v) => (
                        <option key={v} value={v}>
                          {v.replace('_', ' ')}
                        </option>
                      ))}
                    </Select>
                    <Input label="Vehicle plate" placeholder="KDA 245B" value={form.vehiclePlate} onChange={update('vehiclePlate')} required />
                    <Input label="National ID number" value={form.nationalIdNumber} onChange={update('nationalIdNumber')} required />
                  </>
                )}
                <Input label="Password" type="password" minLength={8} value={form.password} onChange={update('password')} required />
              </>
            ) : (
              <>
                <Input label="Phone or email" value={form.identifier} onChange={update('identifier')} required />
                <Input label="Password" type="password" value={form.password} onChange={update('password')} required />
              </>
            )}

            {error && <p className="text-sm text-danger">{error}</p>}

            <Button type="submit" variant="accent" className="w-full" loading={loading}>
              {isRegister ? 'Create account' : 'Log in'}
            </Button>
          </form>

          <p className="mt-4 text-center text-sm text-slate">
            {isRegister ? (
              <>
                Already have an account? <Link to="/login" className="font-semibold text-navy">Log in</Link>
              </>
            ) : (
              <>
                New to HaulIt? <Link to="/register" className="font-semibold text-navy">Create an account</Link>
              </>
            )}
          </p>
        </Card>
      </div>
    </div>
  );
}

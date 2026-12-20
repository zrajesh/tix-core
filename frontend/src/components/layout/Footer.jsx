import { Link } from 'react-router-dom';
export default function Footer() {
  return (
    <footer className="bg-gray-800 text-gray-400 text-center py-6 text-sm mt-auto">
      <p className="text-white font-semibold">RailGoo</p>
      <p className="text-gray-500 mt-1">An Independent Train Booking Platform</p>
      <div className="flex justify-center gap-5 mt-4">
        <Link
          to="/privacy-policy"
          className="hover:text-white transition-colors"
        >
          Privacy Policy
        </Link>
        <Link
          to="/terms"
          className="hover:text-white transition-colors"
        >
          Terms and Conditions
        </Link>
      </div>
    </footer>
  );
}

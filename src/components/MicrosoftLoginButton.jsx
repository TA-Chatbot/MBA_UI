import React from "react";
import { buildSsoLoginUrl } from "../utils/ssoPkce";

const MicrosoftLoginButton = () => {
  // URL đăng nhập phải dựng lúc bấm: mỗi lần cần code_verifier và state mới.
  const handleLogin = async () => {
    window.location.href = await buildSsoLoginUrl();
  };

  return (
    <div className="mt-6">
      <button
        type="button"
        onClick={handleLogin}
        className="flex items-center justify-center gap-3 w-full px-4 py-3 border border-red-600 text-red-600 font-medium rounded-lg transition-colors shadow-md"
      >
        <img
          src="https://img.icons8.com/color/48/microsoft.png"
          alt="microsoft"
          className="w-5 h-5"
        />
        Đăng nhập bằng Email PTIT
      </button>
    </div>
  );
};

export default MicrosoftLoginButton;

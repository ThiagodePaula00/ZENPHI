"use client";

import { ToastContainer } from "react-toastify";

export default function ToastProvider() {
  return (
    <ToastContainer
      position="top-center"
      autoClose={3500}
      closeOnClick
      pauseOnHover
      draggable
      limit={3}
      newestOnTop
      theme="light"
    />
  );
}

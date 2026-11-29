"use client";

import { useId } from "react";
import { useFormContext } from "react-hook-form";
import { CheckoutFormData } from "@/schemas/checkout-schema";
import { User, Mail, Phone } from "lucide-react";

/** Ata el campo a su mensaje de error para los lectores de pantalla. */
function errorProps(fieldId: string, hasError: boolean) {
  return hasError
    ? { "aria-invalid": true, "aria-describedby": `${fieldId}-error` }
    : {};
}

export function PersonalInfoStep() {
  const {
    register,
    formState: { errors },
  } = useFormContext<CheckoutFormData>();
  const uid = useId();
  const nameId = `${uid}-name`;
  const emailId = `${uid}-email`;
  const phoneId = `${uid}-phone`;

  return (
    <div className="space-y-6">
      <div className="text-center mb-8">
        <h2 className="text-2xl font-bold text-stone-900 mb-2">
          Tus Datos Personales
        </h2>
        <p className="text-stone-600">
          Completá tus datos para poder contactarte sobre tu pedido
        </p>
      </div>

      <div className="space-y-4">
        {/* Nombre */}
        <div>
          <label
            htmlFor={nameId}
            className="block text-sm font-medium text-stone-700 mb-2"
          >
            Nombre completo
          </label>
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-stone-400" />
            <input
              {...register("customerName")}
              id={nameId}
              type="text"
              autoComplete="name"
              placeholder="Ej: María González"
              {...errorProps(nameId, !!errors.customerName)}
              className="w-full min-h-11 pl-10 pr-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
            />
          </div>
          {errors.customerName && (
            <p id={`${nameId}-error`} className="mt-1 text-sm text-red-600">
              {errors.customerName.message}
            </p>
          )}
        </div>

        {/* Email */}
        <div>
          <label
            htmlFor={emailId}
            className="block text-sm font-medium text-stone-700 mb-2"
          >
            Email
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-stone-400" />
            <input
              {...register("customerEmail")}
              id={emailId}
              type="email"
              autoComplete="email"
              placeholder="Ej: maria@email.com"
              {...errorProps(emailId, !!errors.customerEmail)}
              className="w-full min-h-11 pl-10 pr-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
            />
          </div>
          {errors.customerEmail && (
            <p id={`${emailId}-error`} className="mt-1 text-sm text-red-600">
              {errors.customerEmail.message}
            </p>
          )}
        </div>

        {/* Teléfono */}
        <div>
          <label
            htmlFor={phoneId}
            className="block text-sm font-medium text-stone-700 mb-2"
          >
            Teléfono
          </label>
          <div className="relative">
            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-stone-400" />
            <input
              {...register("customerPhone")}
              id={phoneId}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="Ej: 11 1234-5678"
              {...errorProps(phoneId, !!errors.customerPhone)}
              className="w-full min-h-11 pl-10 pr-4 py-3 border border-stone-200 rounded-lg text-base focus:ring-2 focus:ring-palm focus:border-transparent transition-all"
            />
          </div>
          {errors.customerPhone && (
            <p id={`${phoneId}-error`} className="mt-1 text-sm text-red-600">
              {errors.customerPhone.message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

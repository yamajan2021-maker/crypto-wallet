package net.veltrixwallet.app;

import android.os.CancellationSignal;
import androidx.credentials.*;
import androidx.credentials.exceptions.*;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "VeltrixPasskey")
public class VeltrixPasskeyPlugin extends Plugin {

    @PluginMethod
    public void register(PluginCall call) {
        String options = call.getString("options");

        if (options == null || options.isEmpty()) {
            call.reject("Missing registration options");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                CredentialManager manager =
                    CredentialManager.create(getActivity());

                CreatePublicKeyCredentialRequest request =
                    new CreatePublicKeyCredentialRequest(options);

                manager.createCredentialAsync(
                    getActivity(),
                    request,
                    new CancellationSignal(),
                    ContextCompat.getMainExecutor(getActivity()),
                    new CredentialManagerCallback<
                        CreateCredentialResponse,
                        CreateCredentialException>() {

                        @Override
                        public void onResult(CreateCredentialResponse result) {
                            try {
                                if (!(result instanceof CreatePublicKeyCredentialResponse)) {
                                    call.reject("Invalid credential response");
                                    return;
                                }

                                String json =
                                    ((CreatePublicKeyCredentialResponse) result)
                                    .getRegistrationResponseJson();

                                JSObject data = new JSObject();
                                data.put("response", new JSObject(json));
                                call.resolve(data);
                            } catch (Exception e) {
                                call.reject("Invalid registration response");
                            }
                        }

                        @Override
                        public void onError(CreateCredentialException e) {
                            call.reject("Passkey registration failed: " + e.getType());
                        }
                    }
                );
            } catch (Exception e) {
                call.reject("Passkey registration unavailable");
            }
        });
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        String options = call.getString("options");

        if (options == null || options.isEmpty()) {
            call.reject("Missing authentication options");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                CredentialManager manager =
                    CredentialManager.create(getActivity());

                GetPublicKeyCredentialOption option =
                    new GetPublicKeyCredentialOption(options);

                GetCredentialRequest request =
                    new GetCredentialRequest.Builder()
                    .addCredentialOption(option)
                    .build();

                manager.getCredentialAsync(
                    getActivity(),
                    request,
                    new CancellationSignal(),
                    ContextCompat.getMainExecutor(getActivity()),
                    new CredentialManagerCallback<
                        GetCredentialResponse,
                        GetCredentialException>() {

                        @Override
                        public void onResult(GetCredentialResponse result) {
                            try {
                                Credential credential = result.getCredential();

                                if (!(credential instanceof PublicKeyCredential)) {
                                    call.reject("Invalid credential type");
                                    return;
                                }

                                String json =
                                    ((PublicKeyCredential) credential)
                                    .getAuthenticationResponseJson();

                                JSObject data = new JSObject();
                                data.put("response", new JSObject(json));
                                call.resolve(data);
                            } catch (Exception e) {
                                call.reject("Invalid authentication response");
                            }
                        }

                        @Override
                        public void onError(GetCredentialException e) {
                            call.reject("Passkey authentication failed: " + e.getType());
                        }
                    }
                );
            } catch (Exception e) {
                call.reject("Passkey authentication unavailable");
            }
        });
    }
}

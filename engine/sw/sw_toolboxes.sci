function sw__o = sw_toolboxes(sw__q)
    // Toolboxes that Scilab's own package manager reports, and the modules this build ships with.
    sw__i = atomsGetInstalled();
    sw__l = atomsGetLoaded();
    sw__a = list();
    for sw__k = 1:size(sw__i, 1)
        sw__on = %f;
        if sw__l <> [] then
            sw__on = or(sw__l(:, 1) == sw__i(sw__k, 1) & sw__l(:, 2) == sw__i(sw__k, 2));
        end
        sw__a($ + 1) = struct("name", sw__i(sw__k, 1), "version", sw__i(sw__k, 2), "loaded", sw__on);
    end
    sw__o = struct("installed", sw__a, "modules", list(getmodules()'));
endfunction
